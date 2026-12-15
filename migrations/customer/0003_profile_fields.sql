-- Migration number: 0003
-- CUSTOMER_DB: profile page ke fields. home_address map pin ka address rahega, address_line flat/building.
ALTER TABLE customers ADD COLUMN age INTEGER;
ALTER TABLE customers ADD COLUMN address_line TEXT;
ALTER TABLE customers ADD COLUMN city TEXT;
ALTER TABLE customers ADD COLUMN state TEXT;
ALTER TABLE customers ADD COLUMN pincode TEXT;
