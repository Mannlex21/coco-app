


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE TYPE "public"."section_visualization_type" AS ENUM (
    'list',
    'grid'
);


ALTER TYPE "public"."section_visualization_type" OWNER TO "postgres";


CREATE TYPE "public"."visualization_type" AS ENUM (
    'list',
    'grid'
);


ALTER TYPE "public"."visualization_type" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  INSERT INTO public.users (id, email, name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data->>'name');
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."swap_sections_position"("current_id" "uuid", "current_pos" integer, "target_id" "uuid", "target_pos" integer) RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  -- Actualizamos la primera sección
  UPDATE sections 
  SET position = target_pos 
  WHERE id = current_id;

  -- Actualizamos la segunda sección
  UPDATE sections 
  SET position = current_pos 
  WHERE id = target_id;
END;
$$;


ALTER FUNCTION "public"."swap_sections_position"("current_id" "uuid", "current_pos" integer, "target_id" "uuid", "target_pos" integer) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."business_hours" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "day_of_week" integer NOT NULL,
    "open_time" time without time zone NOT NULL,
    "close_time" time without time zone NOT NULL,
    "is_closed" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."business_hours" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."businesses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "ownerId" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "category" "text" DEFAULT 'food'::"text",
    "address" "text" NOT NULL,
    "location" "jsonb",
    "phone" "text" NOT NULL,
    "logoUrl" "text",
    "coverUrl" "text",
    "isOpen" boolean DEFAULT false,
    "deliveryCost" numeric DEFAULT 20.0,
    "ownDriverIds" "text"[] DEFAULT '{}'::"text"[],
    "plan" "text" DEFAULT 'free'::"text",
    "platformFee" numeric DEFAULT 0.0,
    "weeklyDebt" numeric DEFAULT 0.0,
    "lastPaymentDate" timestamp with time zone,
    "paymentDeadline" timestamp with time zone,
    "status" "text" DEFAULT 'pending_approval'::"text",
    "rating" numeric DEFAULT 0.0,
    "totalOrders" integer DEFAULT 0,
    "createdAt" timestamp with time zone DEFAULT "now"(),
    "updatedAt" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."businesses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."modifier_groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid",
    "name" "text" NOT NULL,
    "internal_name" "text",
    "min_selectable" integer DEFAULT 0,
    "max_selectable" integer DEFAULT 1,
    "is_available" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL
);


ALTER TABLE "public"."modifier_groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."modifier_options" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "modifier_group_id" "uuid",
    "name" "text" NOT NULL,
    "extra_price" numeric(10,2) DEFAULT 0.00,
    "is_available" boolean DEFAULT true NOT NULL
);


ALTER TABLE "public"."modifier_options" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "price_at_order" numeric(10,2) NOT NULL,
    "selected_modifiers" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."order_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "client_id" "uuid" NOT NULL,
    "driver_id" "uuid",
    "address_id" "uuid",
    "delivery_address_text" "text" NOT NULL,
    "delivery_location" "jsonb" NOT NULL,
    "subtotal" numeric(10,2) NOT NULL,
    "delivery_cost" numeric(10,2) NOT NULL,
    "platform_fee" numeric(10,2) NOT NULL,
    "total" numeric(10,2) NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_cross_sell_groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "origin_product_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "position" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "is_available" boolean DEFAULT true NOT NULL,
    "visualization_type" "public"."section_visualization_type" DEFAULT 'list'::"public"."section_visualization_type" NOT NULL
);


ALTER TABLE "public"."product_cross_sell_groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_cross_sell_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "suggested_product_id" "uuid" NOT NULL,
    "override_price" numeric(10,2),
    "position" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL
);


ALTER TABLE "public"."product_cross_sell_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_modifiers" (
    "product_id" "uuid" NOT NULL,
    "modifier_group_id" "uuid" NOT NULL
);


ALTER TABLE "public"."product_modifiers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_sections" (
    "product_id" "uuid" NOT NULL,
    "section_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL
);


ALTER TABLE "public"."product_sections" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "price" numeric(10,2) DEFAULT 0.00 NOT NULL,
    "image_url" "text",
    "is_available" boolean DEFAULT true NOT NULL,
    "position" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL
);


ALTER TABLE "public"."products" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "business_id" "uuid",
    "name" "text" NOT NULL,
    "description" "text",
    "position" integer DEFAULT 0,
    "is_available" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "visualization_type" "public"."section_visualization_type" DEFAULT 'list'::"public"."section_visualization_type" NOT NULL
);


ALTER TABLE "public"."sections" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_addresses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "address" "text" NOT NULL,
    "location" "jsonb" NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."user_addresses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" NOT NULL,
    "name" "text",
    "phone" "text",
    "email" "text",
    "role" "text" DEFAULT 'business'::"text",
    "status" "text" DEFAULT 'active'::"text",
    "fcm_token" "text",
    "avatar_url" "text",
    "last_active_business_id" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."users" OWNER TO "postgres";


ALTER TABLE ONLY "public"."business_hours"
    ADD CONSTRAINT "business_hours_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."businesses"
    ADD CONSTRAINT "businesses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sections"
    ADD CONSTRAINT "menu_sections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."modifier_groups"
    ADD CONSTRAINT "modifier_groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."modifier_options"
    ADD CONSTRAINT "modifier_options_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_cross_sell_groups"
    ADD CONSTRAINT "product_cross_sell_groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_cross_sell_items"
    ADD CONSTRAINT "product_cross_sell_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_modifiers"
    ADD CONSTRAINT "product_modifiers_pkey" PRIMARY KEY ("product_id", "modifier_group_id");



ALTER TABLE ONLY "public"."product_sections"
    ADD CONSTRAINT "product_sections_pkey" PRIMARY KEY ("product_id", "section_id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_cross_sell_items"
    ADD CONSTRAINT "unique_group_product" UNIQUE ("group_id", "suggested_product_id");



ALTER TABLE ONLY "public"."user_addresses"
    ADD CONSTRAINT "user_addresses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."business_hours"
    ADD CONSTRAINT "business_hours_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."businesses"
    ADD CONSTRAINT "businesses_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sections"
    ADD CONSTRAINT "menu_sections_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."modifier_groups"
    ADD CONSTRAINT "modifier_groups_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."modifier_options"
    ADD CONSTRAINT "modifier_options_modifier_group_id_fkey" FOREIGN KEY ("modifier_group_id") REFERENCES "public"."modifier_groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "public"."user_addresses"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."product_cross_sell_groups"
    ADD CONSTRAINT "product_cross_sell_groups_origin_product_id_fkey" FOREIGN KEY ("origin_product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_cross_sell_items"
    ADD CONSTRAINT "product_cross_sell_items_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."product_cross_sell_groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_cross_sell_items"
    ADD CONSTRAINT "product_cross_sell_items_suggested_product_id_fkey" FOREIGN KEY ("suggested_product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_modifiers"
    ADD CONSTRAINT "product_modifiers_modifier_group_id_fkey" FOREIGN KEY ("modifier_group_id") REFERENCES "public"."modifier_groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_modifiers"
    ADD CONSTRAINT "product_modifiers_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_sections"
    ADD CONSTRAINT "product_sections_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_sections"
    ADD CONSTRAINT "product_sections_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_addresses"
    ADD CONSTRAINT "user_addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id");



CREATE POLICY "Clientes pueden crear sus propias ordenes" ON "public"."orders" FOR INSERT WITH CHECK (("auth"."uid"() = "client_id"));



CREATE POLICY "Clientes pueden ver sus propias ordenes" ON "public"."orders" FOR SELECT USING (("auth"."uid"() = "client_id"));



CREATE POLICY "Los perfiles son visibles por todos" ON "public"."users" FOR SELECT USING (true);



CREATE POLICY "Los usuarios solo pueden actualizar su propio perfil" ON "public"."users" FOR UPDATE USING (("auth"."uid"() = "id"));



CREATE POLICY "Negocios pueden actualizar el estado de la orden" ON "public"."orders" FOR UPDATE USING (("auth"."uid"() IN ( SELECT "businesses"."ownerId"
   FROM "public"."businesses"
  WHERE ("businesses"."id" = "orders"."business_id")))) WITH CHECK (("auth"."uid"() IN ( SELECT "businesses"."ownerId"
   FROM "public"."businesses"
  WHERE ("businesses"."id" = "orders"."business_id"))));



CREATE POLICY "Negocios pueden ver las ordenes que reciben" ON "public"."orders" FOR SELECT USING (("auth"."uid"() IN ( SELECT "businesses"."ownerId"
   FROM "public"."businesses"
  WHERE ("businesses"."id" = "orders"."business_id"))));



CREATE POLICY "Permitir actualización a usuarios autenticados" ON "public"."products" FOR UPDATE USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "Permitir eliminación a usuarios autenticados" ON "public"."product_sections" FOR DELETE USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "Permitir eliminación a usuarios autenticados" ON "public"."products" FOR DELETE USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "Permitir inserción a usuarios autenticados" ON "public"."product_sections" FOR INSERT WITH CHECK (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "Permitir inserción a usuarios autenticados" ON "public"."products" FOR INSERT WITH CHECK (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "Permitir lectura pública de productos" ON "public"."products" FOR SELECT USING (true);



CREATE POLICY "Permitir lectura pública de relaciones" ON "public"."product_sections" FOR SELECT USING (true);



CREATE POLICY "Repartidores pueden actualizar ordenes que toman" ON "public"."orders" FOR UPDATE USING ((("auth"."uid"() = "driver_id") OR ("driver_id" IS NULL))) WITH CHECK (("auth"."uid"() = "driver_id"));



CREATE POLICY "Repartidores pueden ver las ordenes asignadas" ON "public"."orders" FOR SELECT USING (("auth"."uid"() = "driver_id"));



ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."product_sections" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."swap_sections_position"("current_id" "uuid", "current_pos" integer, "target_id" "uuid", "target_pos" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."swap_sections_position"("current_id" "uuid", "current_pos" integer, "target_id" "uuid", "target_pos" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."swap_sections_position"("current_id" "uuid", "current_pos" integer, "target_id" "uuid", "target_pos" integer) TO "service_role";



GRANT ALL ON TABLE "public"."business_hours" TO "anon";
GRANT ALL ON TABLE "public"."business_hours" TO "authenticated";
GRANT ALL ON TABLE "public"."business_hours" TO "service_role";



GRANT ALL ON TABLE "public"."businesses" TO "anon";
GRANT ALL ON TABLE "public"."businesses" TO "authenticated";
GRANT ALL ON TABLE "public"."businesses" TO "service_role";



GRANT ALL ON TABLE "public"."modifier_groups" TO "anon";
GRANT ALL ON TABLE "public"."modifier_groups" TO "authenticated";
GRANT ALL ON TABLE "public"."modifier_groups" TO "service_role";



GRANT ALL ON TABLE "public"."modifier_options" TO "anon";
GRANT ALL ON TABLE "public"."modifier_options" TO "authenticated";
GRANT ALL ON TABLE "public"."modifier_options" TO "service_role";



GRANT ALL ON TABLE "public"."order_items" TO "anon";
GRANT ALL ON TABLE "public"."order_items" TO "authenticated";
GRANT ALL ON TABLE "public"."order_items" TO "service_role";



GRANT ALL ON TABLE "public"."orders" TO "anon";
GRANT ALL ON TABLE "public"."orders" TO "authenticated";
GRANT ALL ON TABLE "public"."orders" TO "service_role";



GRANT ALL ON TABLE "public"."product_cross_sell_groups" TO "anon";
GRANT ALL ON TABLE "public"."product_cross_sell_groups" TO "authenticated";
GRANT ALL ON TABLE "public"."product_cross_sell_groups" TO "service_role";



GRANT ALL ON TABLE "public"."product_cross_sell_items" TO "anon";
GRANT ALL ON TABLE "public"."product_cross_sell_items" TO "authenticated";
GRANT ALL ON TABLE "public"."product_cross_sell_items" TO "service_role";



GRANT ALL ON TABLE "public"."product_modifiers" TO "anon";
GRANT ALL ON TABLE "public"."product_modifiers" TO "authenticated";
GRANT ALL ON TABLE "public"."product_modifiers" TO "service_role";



GRANT ALL ON TABLE "public"."product_sections" TO "anon";
GRANT ALL ON TABLE "public"."product_sections" TO "authenticated";
GRANT ALL ON TABLE "public"."product_sections" TO "service_role";



GRANT ALL ON TABLE "public"."products" TO "anon";
GRANT ALL ON TABLE "public"."products" TO "authenticated";
GRANT ALL ON TABLE "public"."products" TO "service_role";



GRANT ALL ON TABLE "public"."sections" TO "anon";
GRANT ALL ON TABLE "public"."sections" TO "authenticated";
GRANT ALL ON TABLE "public"."sections" TO "service_role";



GRANT ALL ON TABLE "public"."user_addresses" TO "anon";
GRANT ALL ON TABLE "public"."user_addresses" TO "authenticated";
GRANT ALL ON TABLE "public"."user_addresses" TO "service_role";



GRANT ALL ON TABLE "public"."users" TO "anon";
GRANT ALL ON TABLE "public"."users" TO "authenticated";
GRANT ALL ON TABLE "public"."users" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";







