-- ==========================================
-- SALE FIGURE - INITIAL DATABASE STRUCTURE
-- ==========================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. USER PROFILES
CREATE TABLE public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'viewer'
        CHECK (role IN ('admin', 'viewer')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. USER PERMISSIONS
CREATE TABLE public.user_permissions (
    user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    can_new_entry BOOLEAN NOT NULL DEFAULT FALSE,
    can_view BOOLEAN NOT NULL DEFAULT FALSE,
    can_download_report BOOLEAN NOT NULL DEFAULT FALSE,
    can_modify BOOLEAN NOT NULL DEFAULT FALSE,
    can_create_user BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. USER PROFILE AUTOMATIC CREATION
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.user_profiles (id, full_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
    );

    INSERT INTO public.user_permissions (user_id)
    VALUES (NEW.id);

    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. ROOM SALES
CREATE TABLE public.room_sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_no TEXT NOT NULL,
    sale_date DATE NOT NULL DEFAULT (CURRENT_DATE - 1),
    guest_name TEXT NOT NULL,
    company_name TEXT,
    room_no TEXT NOT NULL,
    room_rent NUMERIC(14,2) NOT NULL DEFAULT 0,
    no_of_days NUMERIC(10,2) NOT NULL DEFAULT 1,
    total_rent NUMERIC(14,2) NOT NULL DEFAULT 0,
    food_amt NUMERIC(14,2) NOT NULL DEFAULT 0,
    laundry_amt NUMERIC(14,2) NOT NULL DEFAULT 0,
    gst NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_bill NUMERIC(14,2) NOT NULL DEFAULT 0,
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX room_sales_bill_unique
ON public.room_sales (bill_no);

-- 5. RESTAURANT SALES
CREATE TABLE public.restaurant_sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_no TEXT NOT NULL,
    sale_date DATE NOT NULL DEFAULT (CURRENT_DATE - 1),
    outlet TEXT NOT NULL CHECK (
        outlet IN ('Zaika', 'Sky Lounge', 'Parcel', 'Room Service')
    ),
    guest_name TEXT,
    company_name TEXT,
    bill_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    gst NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_sale_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    room_post NUMERIC(14,2) NOT NULL DEFAULT 0,
    nc NUMERIC(14,2) NOT NULL DEFAULT 0,
    balance NUMERIC(14,2) NOT NULL DEFAULT 0,
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX restaurant_sales_bill_unique
ON public.restaurant_sales (bill_no);

-- 6. RESTAURANT ROOM POSTS
CREATE TABLE public.restaurant_room_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_sale_id UUID NOT NULL
        REFERENCES public.restaurant_sales(id) ON DELETE CASCADE,
    room_bill_no TEXT NOT NULL,
    room_no TEXT NOT NULL,
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. BANQUET SALES
CREATE TABLE public.banquet_sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_no TEXT,
    sale_date DATE NOT NULL DEFAULT (CURRENT_DATE - 1),
    venue TEXT NOT NULL CHECK (
        venue IN ('Jalsa', 'Ground Floor', 'Riwaz', 'The Cube', 'Board Room')
    ),
    sale_type TEXT NOT NULL CHECK (
        sale_type IN ('taxable', 'non_taxable')
    ),
    guest_name TEXT NOT NULL,
    company_name TEXT,
    food_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    gst NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_bill NUMERIC(14,2) NOT NULL DEFAULT 0,
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (sale_type = 'taxable' AND bill_no IS NOT NULL)
        OR
        (sale_type = 'non_taxable' AND bill_no IS NULL)
    )
);

CREATE UNIQUE INDEX banquet_sales_bill_unique
ON public.banquet_sales (bill_no)
WHERE bill_no IS NOT NULL;

-- 8. BANQUET ITEMS
CREATE TABLE public.banquet_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    banquet_sale_id UUID NOT NULL
        REFERENCES public.banquet_sales(id) ON DELETE CASCADE,
    item_name TEXT NOT NULL,
    amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. SALE PAYMENTS
CREATE TABLE public.sale_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_category TEXT NOT NULL CHECK (
        sale_category IN ('room', 'restaurant', 'banquet')
    ),
    sale_id UUID NOT NULL,
    payment_mode TEXT NOT NULL CHECK (
        payment_mode IN ('cash', 'card', 'upi', 'neft', 'dues', 'nc')
    ),
    amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. DUES RECEIVED
CREATE TABLE public.dues_received (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_category TEXT NOT NULL CHECK (
        sale_category IN ('room', 'restaurant', 'banquet')
    ),
    sale_id UUID NOT NULL,
    guest_name TEXT NOT NULL,
    received_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    payment_mode TEXT NOT NULL CHECK (
        payment_mode IN ('cash', 'card', 'upi', 'neft')
    ),
    remarks TEXT,
    received_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. AUDIT LOGS
CREATE TABLE public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id),
    action TEXT NOT NULL,
    table_name TEXT NOT NULL,
    record_id UUID,
    old_data JSONB,
    new_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. INDEXES
CREATE INDEX idx_room_sales_date
ON public.room_sales(sale_date);

CREATE INDEX idx_restaurant_sales_date
ON public.restaurant_sales(sale_date);

CREATE INDEX idx_restaurant_sales_outlet
ON public.restaurant_sales(outlet);

CREATE INDEX idx_banquet_sales_date
ON public.banquet_sales(sale_date);

CREATE INDEX idx_sale_payments_sale
ON public.sale_payments(sale_category, sale_id);

CREATE INDEX idx_dues_received_date
ON public.dues_received(received_date);

CREATE INDEX idx_dues_received_sale
ON public.dues_received(sale_category, sale_id);

-- 13. SECURITY HELPER FUNCTIONS
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_profiles
        WHERE id = (SELECT auth.uid())
        AND role = 'admin'
        AND is_active = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(permission_name TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        public.is_active_admin()
        OR EXISTS (
            SELECT 1
            FROM public.user_profiles p
            JOIN public.user_permissions up ON up.user_id = p.id
            WHERE p.id = (SELECT auth.uid())
            AND p.is_active = TRUE
            AND CASE permission_name
                WHEN 'new_entry' THEN up.can_new_entry
                WHEN 'view' THEN up.can_view
                WHEN 'download_report' THEN up.can_download_report
                WHEN 'modify' THEN up.can_modify
                WHEN 'create_user' THEN up.can_create_user
                ELSE FALSE
            END
        );
$$;

-- 14. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_room_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banquet_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banquet_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dues_received ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 15. USER POLICIES
CREATE POLICY "Users view own profile or admin views all"
ON public.user_profiles FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()) OR public.is_active_admin());

CREATE POLICY "Admins manage profiles"
ON public.user_profiles FOR ALL TO authenticated
USING (public.is_active_admin())
WITH CHECK (public.is_active_admin());

CREATE POLICY "Users view own permissions or admin views all"
ON public.user_permissions FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_active_admin());

CREATE POLICY "Admins manage permissions"
ON public.user_permissions FOR ALL TO authenticated
USING (public.is_active_admin())
WITH CHECK (public.is_active_admin());

-- 16. ROOM SALES POLICIES
CREATE POLICY "View room sales"
ON public.room_sales FOR SELECT TO authenticated
USING (public.has_permission('view'));

CREATE POLICY "Insert room sales"
ON public.room_sales FOR INSERT TO authenticated
WITH CHECK (public.has_permission('new_entry'));

CREATE POLICY "Modify room sales"
ON public.room_sales FOR UPDATE TO authenticated
USING (public.has_permission('modify'))
WITH CHECK (public.has_permission('modify'));

-- 17. RESTAURANT SALES POLICIES
CREATE POLICY "View restaurant sales"
ON public.restaurant_sales FOR SELECT TO authenticated
USING (public.has_permission('view'));

CREATE POLICY "Insert restaurant sales"
ON public.restaurant_sales FOR INSERT TO authenticated
WITH CHECK (public.has_permission('new_entry'));

CREATE POLICY "Modify restaurant sales"
ON public.restaurant_sales FOR UPDATE TO authenticated
USING (public.has_permission('modify'))
WITH CHECK (public.has_permission('modify'));

-- 18. BANQUET SALES POLICIES
CREATE POLICY "View banquet sales"
ON public.banquet_sales FOR SELECT TO authenticated
USING (public.has_permission('view'));

CREATE POLICY "Insert banquet sales"
ON public.banquet_sales FOR INSERT TO authenticated
WITH CHECK (public.has_permission('new_entry'));

CREATE POLICY "Modify banquet sales"
ON public.banquet_sales FOR UPDATE TO authenticated
USING (public.has_permission('modify'))
WITH CHECK (public.has_permission('modify'));

-- 19. CHILD TABLE POLICIES
CREATE POLICY "View room posts"
ON public.restaurant_room_posts FOR SELECT TO authenticated
USING (public.has_permission('view'));

CREATE POLICY "Insert room posts"
ON public.restaurant_room_posts FOR INSERT TO authenticated
WITH CHECK (public.has_permission('new_entry'));

CREATE POLICY "View banquet items"
ON public.banquet_items FOR SELECT TO authenticated
USING (public.has_permission('view'));

CREATE POLICY "Insert banquet items"
ON public.banquet_items FOR INSERT TO authenticated
WITH CHECK (public.has_permission('new_entry'));

CREATE POLICY "View sale payments"
ON public.sale_payments FOR SELECT TO authenticated
USING (public.has_permission('view'));

CREATE POLICY "Insert sale payments"
ON public.sale_payments FOR INSERT TO authenticated
WITH CHECK (public.has_permission('new_entry'));

CREATE POLICY "View dues received"
ON public.dues_received FOR SELECT TO authenticated
USING (public.has_permission('view'));

CREATE POLICY "Insert dues received"
ON public.dues_received FOR INSERT TO authenticated
WITH CHECK (public.has_permission('new_entry'));

CREATE POLICY "View audit logs"
ON public.audit_logs FOR SELECT TO authenticated
USING (public.is_active_admin());

-- 20. GRANTS
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE ON
    public.room_sales,
    public.restaurant_sales,
    public.banquet_sales,
    public.restaurant_room_posts,
    public.banquet_items,
    public.sale_payments,
    public.dues_received
TO authenticated;

GRANT SELECT ON public.user_profiles, public.user_permissions, public.audit_logs
TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT) TO authenticated;

