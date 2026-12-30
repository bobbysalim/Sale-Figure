BEGIN;

TRUNCATE TABLE
  public.room_food_bills,
  public.dues_received,
  public.sale_payments,
  public.restaurant_room_posts,
  public.banquet_items,
  public.room_sales,
  public.restaurant_sales,
  public.banquet_sales
RESTART IDENTITY CASCADE;

COMMIT;
