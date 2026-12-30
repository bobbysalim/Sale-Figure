ALTER TABLE public.restaurant_sales
ADD COLUMN room_no TEXT;

CREATE TABLE public.room_food_bills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_type TEXT NOT NULL CHECK (
        source_type IN ('room_service', 'room_post')
    ),
    source_id UUID NOT NULL,
    sale_date DATE NOT NULL,
    room_no TEXT NOT NULL,
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    settled BOOLEAN NOT NULL DEFAULT FALSE,
    settled_room_sale_id UUID REFERENCES public.room_sales(id),
    settled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (source_type, source_id)
);

CREATE INDEX idx_room_food_bills_pending
ON public.room_food_bills(room_no)
WHERE settled = FALSE;

ALTER TABLE public.room_food_bills
ENABLE ROW LEVEL SECURITY;

CREATE POLICY "View room food bills"
ON public.room_food_bills
FOR SELECT TO authenticated
USING (public.has_permission('view'));

CREATE POLICY "Insert room food bills"
ON public.room_food_bills
FOR INSERT TO authenticated
WITH CHECK (public.has_permission('new_entry'));

CREATE POLICY "Settle room food bills"
ON public.room_food_bills
FOR UPDATE TO authenticated
USING (public.has_permission('new_entry'))
WITH CHECK (public.has_permission('new_entry'));

GRANT SELECT, INSERT, UPDATE
ON public.room_food_bills TO authenticated;

-- Preserve existing Room Post entries as pending Room Food Bills
INSERT INTO public.room_food_bills
    (source_type, source_id, sale_date, room_no, amount)
SELECT
    'room_post',
    rp.id,
    rs.sale_date,
    rp.room_no,
    rp.amount
FROM public.restaurant_room_posts rp
JOIN public.restaurant_sales rs
    ON rs.id = rp.restaurant_sale_id;

ALTER TABLE public.room_sales ALTER COLUMN guest_name DROP NOT NULL;

ALTER TABLE public.room_sales ADD COLUMN food_payment_allocation JSONB NOT NULL DEFAULT '[]'::jsonb;

-- ROOM SALE + ROOM FOOD BILL ATOMIC SETTLEMENT
CREATE OR REPLACE FUNCTION public.save_room_sale_with_food_settlement(
    p_sale JSONB,
    p_payments JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_sale_id UUID;
    v_room_no TEXT;
    v_food_amount NUMERIC(14,2);
    v_food_gst NUMERIC(14,2);
    v_food_total NUMERIC(14,2);
    v_pending_total NUMERIC(14,2);
    v_allocation JSONB := '[]'::JSONB;
    v_payment RECORD;
    v_remaining NUMERIC(14,2);
    v_allocated NUMERIC(14,2);
    v_payment_total NUMERIC(14,2);
BEGIN
    v_user_id := (SELECT auth.uid());

    IF v_user_id IS NULL
       OR NOT public.has_permission('new_entry') THEN
        RAISE EXCEPTION 'Permission denied.';
    END IF;

    v_room_no := NULLIF(TRIM(p_sale->>'room_no'), '');
    v_food_amount := COALESCE((p_sale->>'food_amt')::NUMERIC, 0);
    v_food_gst := ROUND(v_food_amount * 0.05, 2);
    v_food_total := v_food_amount + v_food_gst;

    IF v_room_no IS NULL THEN
        RAISE EXCEPTION 'Room Number is required.';
    END IF;

    IF v_food_amount < 0 THEN
        RAISE EXCEPTION 'Food Amount cannot be negative.';
    END IF;

    IF jsonb_typeof(p_payments) <> 'array' THEN
        RAISE EXCEPTION 'Invalid payment details.';
    END IF;

    SELECT COALESCE(SUM((item->>'amount')::NUMERIC), 0)
    INTO v_payment_total
    FROM jsonb_array_elements(p_payments) AS payments(item);

    IF ABS(
        v_payment_total -
        COALESCE((p_sale->>'total_bill')::NUMERIC, 0)
    ) >= 0.01 THEN
        RAISE EXCEPTION 'Payment total must equal Room Sale Total Bill.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_payments) AS payments(item)
        WHERE COALESCE((item->>'amount')::NUMERIC, 0) < 0
           OR item->>'payment_mode' NOT IN
              ('cash', 'card', 'upi', 'neft', 'dues')
    ) THEN
        RAISE EXCEPTION 'Invalid payment mode or amount.';
    END IF;

    -- Lock pending food bills for this room.
    PERFORM id
    FROM public.room_food_bills
    WHERE room_no = v_room_no
      AND settled = FALSE
    ORDER BY created_at, id
    FOR UPDATE;

    SELECT COALESCE(SUM(amount), 0)
    INTO v_pending_total
    FROM public.room_food_bills
    WHERE room_no = v_room_no
      AND settled = FALSE;

    -- Food can be paid separately. Zero food leaves pending bills untouched.
    IF v_food_total > 0
       AND v_pending_total > 0
       AND ABS(v_pending_total - v_food_total) >= 0.01 THEN
        RAISE EXCEPTION
          'Pending Room Food Bill is %, but Room Sale Food with GST is %.',
          v_pending_total, v_food_total;
    END IF;

    INSERT INTO public.room_sales (
        bill_no,
        sale_date,
        guest_name,
        company_name,
        room_no,
        room_rent,
        no_of_days,
        total_rent,
        food_amt,
        laundry_amt,
        gst,
        total_bill,
        created_by
    )
    VALUES (
        p_sale->>'bill_no',
        (p_sale->>'sale_date')::DATE,
        NULL,
        NULLIF(p_sale->>'company_name', ''),
        v_room_no,
        COALESCE((p_sale->>'room_rent')::NUMERIC, 0),
        COALESCE((p_sale->>'no_of_days')::NUMERIC, 0),
        COALESCE((p_sale->>'total_rent')::NUMERIC, 0),
        v_food_amount,
        COALESCE((p_sale->>'laundry_amt')::NUMERIC, 0),
        COALESCE((p_sale->>'gst')::NUMERIC, 0),
        COALESCE((p_sale->>'total_bill')::NUMERIC, 0),
        v_user_id
    )
    RETURNING id INTO v_sale_id;

    INSERT INTO public.sale_payments (
        sale_category,
        sale_id,
        payment_mode,
        amount,
        created_by
    )
    SELECT
        'room',
        v_sale_id,
        item->>'payment_mode',
        (item->>'amount')::NUMERIC,
        v_user_id
    FROM jsonb_array_elements(p_payments) AS payments(item)
    WHERE (item->>'amount')::NUMERIC > 0;

    -- Allocate food amount from the largest payment mode first.
    IF v_food_total > 0 AND v_pending_total > 0 THEN
        v_remaining := v_food_total;

        FOR v_payment IN
            SELECT
                item->>'payment_mode' AS payment_mode,
                (item->>'amount')::NUMERIC AS amount
            FROM jsonb_array_elements(p_payments) AS payments(item)
            WHERE (item->>'amount')::NUMERIC > 0
            ORDER BY (item->>'amount')::NUMERIC DESC,
                     item->>'payment_mode'
        LOOP
            EXIT WHEN v_remaining <= 0;

            v_allocated := LEAST(v_payment.amount, v_remaining);

            IF v_allocated > 0 THEN
                v_allocation := v_allocation || jsonb_build_array(
                    jsonb_build_object(
                        'payment_mode', v_payment.payment_mode,
                        'amount', v_allocated
                    )
                );

                v_remaining := v_remaining - v_allocated;
            END IF;
        END LOOP;

        IF v_remaining > 0.01 THEN
            RAISE EXCEPTION 'Food payment allocation could not be completed.';
        END IF;

        UPDATE public.room_sales
        SET food_payment_allocation = v_allocation
        WHERE id = v_sale_id;

        UPDATE public.room_food_bills
        SET
            settled = TRUE,
            settled_room_sale_id = v_sale_id,
            settled_at = NOW()
        WHERE room_no = v_room_no
          AND settled = FALSE;
    END IF;

    RETURN v_sale_id;
END;
$$;

REVOKE ALL ON FUNCTION
public.save_room_sale_with_food_settlement(JSONB, JSONB)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
public.save_room_sale_with_food_settlement(JSONB, JSONB)
TO authenticated;

