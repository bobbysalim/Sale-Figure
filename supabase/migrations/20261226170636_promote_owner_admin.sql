DO $$
DECLARE
    admin_id UUID;
BEGIN
    SELECT id INTO admin_id
    FROM auth.users
    WHERE lower(email) = lower('bobbysalim@gmail.com');

    IF admin_id IS NULL THEN
        RAISE EXCEPTION 'Owner Admin user not found';
    END IF;

    UPDATE public.user_profiles
    SET role = 'admin',
        is_active = TRUE,
        updated_at = NOW()
    WHERE id = admin_id;

    UPDATE public.user_permissions
    SET can_new_entry = TRUE,
        can_view = TRUE,
        can_download_report = TRUE,
        can_modify = TRUE,
        can_create_user = TRUE,
        updated_at = NOW()
    WHERE user_id = admin_id;

    RAISE NOTICE 'Owner Admin permissions successfully updated';
END
$$;
