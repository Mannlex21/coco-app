-- Giros que faltaban y dos nombres que se repetían con otro giro.
INSERT INTO public.business_categories (id, label, group_id, position, default_fulfillment_modes, default_service_places) VALUES
  ('butcher', 'Carnicería', 'food_drink', 80, '{delivery,pickup}', '{at_business}'),
  ('poultry', 'Pollería', 'food_drink', 90, '{delivery,pickup}', '{at_business}'),
  ('seafood', 'Pescadería y mariscos', 'food_drink', 100, '{delivery,pickup}', '{at_business}'),
  ('produce', 'Frutería y verdulería', 'food_drink', 110, '{delivery,pickup}', '{at_business}'),
  ('dairy', 'Cremería y salchichonería', 'food_drink', 120, '{delivery,pickup}', '{at_business}'),
  ('water', 'Agua purificada', 'food_drink', 130, '{delivery,pickup}', '{at_business}'),
  ('candy', 'Dulcería', 'food_drink', 140, '{delivery,pickup}', '{at_business}'),
  ('auto_parts', 'Refaccionaria', 'shops', 160, '{delivery,pickup}', '{at_business}'),
  ('electronics', 'Celulares y electrónica', 'shops', 170, '{delivery,pickup}', '{at_business}'),
  ('toys', 'Juguetería', 'shops', 180, '{delivery,pickup}', '{at_business}'),
  ('laundry', 'Lavandería y tintorería', 'services_appointments', 70, '{service}', '{at_business}')
ON CONFLICT (id) DO NOTHING;

UPDATE public.business_categories SET label = 'Restaurante' WHERE id = 'food';
UPDATE public.business_categories SET label = 'Florería' WHERE id = 'florist';
