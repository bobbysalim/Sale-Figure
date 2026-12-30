ALTER TABLE public.restaurant_sales
  ALTER COLUMN bill_no DROP NOT NULL;

ALTER TABLE public.restaurant_room_posts
  ALTER COLUMN room_bill_no DROP NOT NULL;
