export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          admin_id: string
          created_at: string
          detail: NonNullable<Json>
          id: string
          target_id: string | null
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_id: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          admin_id?: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          target_id?: string | null
          target_type?: string
        }
        Relationships: []
      }
      business_activity: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          business_id: string
          created_at: string
          detail: NonNullable<Json>
          id: string
          order_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          business_id: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          order_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          business_id?: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "business_activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_activity_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_categories: {
        Row: {
          active: boolean
          default_fulfillment_modes: string[]
          default_service_places: string[]
          group_id: string
          id: string
          label: string
          position: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          default_fulfillment_modes?: string[]
          default_service_places?: string[]
          group_id: string
          id: string
          label: string
          position?: number
        }
        Update: {
          active?: boolean
          default_fulfillment_modes?: string[]
          default_service_places?: string[]
          group_id?: string
          id?: string
          label?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "business_categories_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "business_category_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      business_category_groups: {
        Row: {
          active: boolean
          id: string
          position: number
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id: string
          position?: number
          title: string
        }
        Update: {
          active?: boolean
          id?: string
          position?: number
          title?: string
        }
        Relationships: []
      }
      business_coverage: {
        Row: {
          business_id: string
          created_at: string
          delivery_cost: number | null
          municipality_key: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          delivery_cost?: number | null
          municipality_key: string
        }
        Update: {
          business_id?: string
          created_at?: string
          delivery_cost?: number | null
          municipality_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_coverage_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_coverage_municipality_key_fkey"
            columns: ["municipality_key"]
            isOneToOne: false
            referencedRelation: "mx_zones"
            referencedColumns: ["key"]
          },
        ]
      }
      business_drivers: {
        Row: {
          accepted_at: string | null
          business_id: string
          created_at: string
          driver_id: string
          id: string
          paused: boolean
          schedule: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          business_id: string
          created_at?: string
          driver_id: string
          id?: string
          paused?: boolean
          schedule?: Json | null
          status?: string
        }
        Update: {
          accepted_at?: string | null
          business_id?: string
          created_at?: string
          driver_id?: string
          id?: string
          paused?: boolean
          schedule?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_drivers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_drivers_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      business_favorites: {
        Row: {
          business_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_favorites_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_hours: {
        Row: {
          business_id: string
          close_time: string
          day_of_week: number
          id: string
          is_closed: boolean
          open_time: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          close_time: string
          day_of_week: number
          id?: string
          is_closed?: boolean
          open_time: string
        }
        Update: {
          business_id?: string
          close_time?: string
          day_of_week?: number
          id?: string
          is_closed?: boolean
          open_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_hours_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_ledger: {
        Row: {
          amount: number
          balance_after: number
          business_id: string
          created_at: string
          id: string
          kind: string
          note: string | null
          order_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          business_id: string
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          order_id?: string | null
        }
        Update: {
          amount?: number
          balance_after?: number
          business_id?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "business_ledger_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      business_payment_info: {
        Row: {
          account_holder: string | null
          bank_name: string | null
          business_id: string
          clabe: string | null
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_holder?: string | null
          bank_name?: string | null
          business_id: string
          clabe?: string | null
          notes?: string | null
          updated_at?: string
        }
        Update: {
          account_holder?: string | null
          bank_name?: string | null
          business_id?: string
          clabe?: string | null
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_payment_info_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_staff: {
        Row: {
          accepted_at: string | null
          business_id: string
          created_at: string
          id: string
          notify: NonNullable<Json>
          permissions: NonNullable<Json>
          schedule: Json | null
          status: string
          suspended_note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          business_id: string
          created_at?: string
          id?: string
          notify?: NonNullable<Json>
          permissions?: NonNullable<Json>
          schedule?: Json | null
          status?: string
          suspended_note?: string | null
          user_id: string
        }
        Update: {
          accepted_at?: string | null
          business_id?: string
          created_at?: string
          id?: string
          notify?: NonNullable<Json>
          permissions?: NonNullable<Json>
          schedule?: Json | null
          status?: string
          suspended_note?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_staff_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_staff_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          address: string
          address_parts: Json | null
          autoAssignDrivers: boolean
          autoAssignIndependents: boolean
          autoSchedule: boolean
          category: string | null
          coverUrl: string | null
          createdAt: string | null
          deactivatedFrom: string | null
          delivery_vehicles: string[] | null
          deliveryCost: number | null
          deposit_amount: number
          deposit_hold_minutes: number
          deposit_refund_days: number
          deposit_required: boolean
          description: string | null
          free_shipping_min: number | null
          free_shipping_sponsor: string
          fulfillment_modes: string[]
          id: string
          isOpen: boolean | null
          lastPaymentDate: string | null
          location: Json | null
          logoUrl: string | null
          max_staff: number
          minOrder: number
          municipality_key: string | null
          name: string
          openingHours: NonNullable<Json>
          own_delivery_pricing: boolean
          ownerId: string
          paymentDeadline: string | null
          phone: string
          plan: string | null
          platformFee: number | null
          prepTimeMinutes: number
          rating: number | null
          require_delivery_pin: boolean
          service_capacity: number
          service_places: string[]
          service_slot_minutes: number
          service_strikes_from: string | null
          status: string | null
          timezone: string
          totalOrders: number | null
          updatedAt: string | null
          weeklyDebt: number | null
        }
        ComputedFields: never
        Insert: {
          address: string
          address_parts?: Json | null
          autoAssignDrivers?: boolean
          autoAssignIndependents?: boolean
          autoSchedule?: boolean
          category?: string | null
          coverUrl?: string | null
          createdAt?: string | null
          deactivatedFrom?: string | null
          delivery_vehicles?: string[] | null
          deliveryCost?: number | null
          deposit_amount?: number
          deposit_hold_minutes?: number
          deposit_refund_days?: number
          deposit_required?: boolean
          description?: string | null
          free_shipping_min?: number | null
          free_shipping_sponsor?: string
          fulfillment_modes?: string[]
          id?: string
          isOpen?: boolean | null
          lastPaymentDate?: string | null
          location?: Json | null
          logoUrl?: string | null
          max_staff?: number
          minOrder?: number
          municipality_key?: string | null
          name: string
          openingHours?: NonNullable<Json>
          own_delivery_pricing?: boolean
          ownerId: string
          paymentDeadline?: string | null
          phone: string
          plan?: string | null
          platformFee?: number | null
          prepTimeMinutes?: number
          rating?: number | null
          require_delivery_pin?: boolean
          service_capacity?: number
          service_places?: string[]
          service_slot_minutes?: number
          service_strikes_from?: string | null
          status?: string | null
          timezone?: string
          totalOrders?: number | null
          updatedAt?: string | null
          weeklyDebt?: number | null
        }
        Update: {
          address?: string
          address_parts?: Json | null
          autoAssignDrivers?: boolean
          autoAssignIndependents?: boolean
          autoSchedule?: boolean
          category?: string | null
          coverUrl?: string | null
          createdAt?: string | null
          deactivatedFrom?: string | null
          delivery_vehicles?: string[] | null
          deliveryCost?: number | null
          deposit_amount?: number
          deposit_hold_minutes?: number
          deposit_refund_days?: number
          deposit_required?: boolean
          description?: string | null
          free_shipping_min?: number | null
          free_shipping_sponsor?: string
          fulfillment_modes?: string[]
          id?: string
          isOpen?: boolean | null
          lastPaymentDate?: string | null
          location?: Json | null
          logoUrl?: string | null
          max_staff?: number
          minOrder?: number
          municipality_key?: string | null
          name?: string
          openingHours?: NonNullable<Json>
          own_delivery_pricing?: boolean
          ownerId?: string
          paymentDeadline?: string | null
          phone?: string
          plan?: string | null
          platformFee?: number | null
          prepTimeMinutes?: number
          rating?: number | null
          require_delivery_pin?: boolean
          service_capacity?: number
          service_places?: string[]
          service_slot_minutes?: number
          service_strikes_from?: string | null
          status?: string | null
          timezone?: string
          totalOrders?: number | null
          updatedAt?: string | null
          weeklyDebt?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "businesses_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "business_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "businesses_municipality_key_fkey"
            columns: ["municipality_key"]
            isOneToOne: false
            referencedRelation: "mx_zones"
            referencedColumns: ["key"]
          },
        ]
      }
      client_reports: {
        Row: {
          action: string | null
          admin_note: string | null
          business_id: string
          client_id: string
          created_at: string
          evidence_urls: string[]
          id: string
          order_id: string
          reason: string
          resolved_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          admin_note?: string | null
          business_id: string
          client_id: string
          created_at?: string
          evidence_urls: string[]
          id?: string
          order_id: string
          reason: string
          resolved_at?: string | null
          status?: string
        }
        Update: {
          action?: string | null
          admin_note?: string | null
          business_id?: string
          client_id?: string
          created_at?: string
          evidence_urls?: string[]
          id?: string
          order_id?: string
          reason?: string
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_reports_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reports_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      code_redeem_attempts: {
        Row: {
          attempted_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          user_id: string
        }
        Update: {
          attempted_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "code_redeem_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_availability: {
        Row: {
          driver_id: string
          independent_mode: boolean
          is_online: boolean
          orders_changed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          driver_id: string
          independent_mode?: boolean
          is_online?: boolean
          orders_changed_at?: string | null
          updated_at?: string
        }
        Update: {
          driver_id?: string
          independent_mode?: boolean
          is_online?: boolean
          orders_changed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_availability_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_coverage: {
        Row: {
          created_at: string
          driver_id: string
          municipality_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          driver_id: string
          municipality_key: string
        }
        Update: {
          created_at?: string
          driver_id?: string
          municipality_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_coverage_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_coverage_municipality_key_fkey"
            columns: ["municipality_key"]
            isOneToOne: false
            referencedRelation: "mx_zones"
            referencedColumns: ["key"]
          },
        ]
      }
      driver_link_codes: {
        Row: {
          code: string
          driver_id: string
          expires_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          driver_id: string
          expires_at: string
        }
        Update: {
          code?: string
          driver_id?: string
          expires_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_link_codes_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_presence: {
        Row: {
          driver_id: string
          last_seen_at: string
        }
        ComputedFields: never
        Insert: {
          driver_id: string
          last_seen_at?: string
        }
        Update: {
          driver_id?: string
          last_seen_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_presence_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_vehicles: {
        Row: {
          brand: string | null
          color: string | null
          created_at: string
          driver_id: string
          id: string
          is_active: boolean
          model: string | null
          photo_url: string | null
          plate: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          color?: string | null
          created_at?: string
          driver_id: string
          id?: string
          is_active?: boolean
          model?: string | null
          photo_url?: string | null
          plate?: string | null
          type: string
        }
        Update: {
          brand?: string | null
          color?: string | null
          created_at?: string
          driver_id?: string
          id?: string
          is_active?: boolean
          model?: string | null
          photo_url?: string | null
          plate?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_vehicles_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_vehicles_type_fkey"
            columns: ["type"]
            isOneToOne: false
            referencedRelation: "vehicle_types"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_group_options: {
        Row: {
          group_id: string
          option_id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          group_id: string
          option_id: string
          position?: number
        }
        Update: {
          group_id?: string
          option_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "modifier_group_options_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "modifier_group_options_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "modifier_options"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_groups: {
        Row: {
          business_id: string | null
          created_at: string
          id: string
          internal_name: string | null
          is_available: boolean
          max_selectable: number | null
          min_selectable: number | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          created_at?: string
          id?: string
          internal_name?: string | null
          is_available?: boolean
          max_selectable?: number | null
          min_selectable?: number | null
          name: string
          updated_at?: string
        }
        Update: {
          business_id?: string | null
          created_at?: string
          id?: string
          internal_name?: string | null
          is_available?: boolean
          max_selectable?: number | null
          min_selectable?: number | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_groups_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_options: {
        Row: {
          business_id: string
          extra_price: number | null
          id: string
          is_available: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          extra_price?: number | null
          id?: string
          is_available?: boolean
          name: string
        }
        Update: {
          business_id?: string
          extra_price?: number | null
          id?: string
          is_available?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_options_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      municipality_fees: {
        Row: {
          delivery_minutes: number
          fee_kind: string
          fee_max: number
          fee_min: number
          fee_value: number
          grace_percent: number
          municipality_a: string
          municipality_b: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          delivery_minutes?: number
          fee_kind?: string
          fee_max?: number
          fee_min?: number
          fee_value?: number
          grace_percent?: number
          municipality_a: string
          municipality_b: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          delivery_minutes?: number
          fee_kind?: string
          fee_max?: number
          fee_min?: number
          fee_value?: number
          grace_percent?: number
          municipality_a?: string
          municipality_b?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "municipality_fees_municipality_a_fkey"
            columns: ["municipality_a"]
            isOneToOne: false
            referencedRelation: "mx_zones"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "municipality_fees_municipality_b_fkey"
            columns: ["municipality_b"]
            isOneToOne: false
            referencedRelation: "mx_zones"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "municipality_fees_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      mx_municipalities: {
        Row: {
          key: string | null
          municipality: string
          state: string
        }
        ComputedFields: never
        Insert: {
          key?: never
          municipality: string
          state: string
        }
        Update: {
          key?: never
          municipality?: string
          state?: string
        }
        Relationships: []
      }
      mx_zones: {
        Row: {
          distance_km: number | null
          inegi_code: string | null
          key: string | null
          locality: string | null
          municipality_key: string
          population: number | null
        }
        ComputedFields: never
        Insert: {
          distance_km?: number | null
          inegi_code?: string | null
          key?: never
          locality?: string | null
          municipality_key: string
          population?: number | null
        }
        Update: {
          distance_km?: number | null
          inegi_code?: string | null
          key?: never
          locality?: string | null
          municipality_key?: string
          population?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mx_zones_municipality_key_fkey"
            columns: ["municipality_key"]
            isOneToOne: false
            referencedRelation: "mx_municipalities"
            referencedColumns: ["key"]
          },
        ]
      }
      order_business_reports: {
        Row: {
          action: string
          business_id: string
          created_at: string
          driver_id: string
          id: string
          kind: string
          note: string | null
          order_id: string
          reported_by: string
        }
        ComputedFields: never
        Insert: {
          action: string
          business_id: string
          created_at?: string
          driver_id: string
          id?: string
          kind: string
          note?: string | null
          order_id: string
          reported_by: string
        }
        Update: {
          action?: string
          business_id?: string
          created_at?: string
          driver_id?: string
          id?: string
          kind?: string
          note?: string | null
          order_id?: string
          reported_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_business_reports_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_business_reports_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_business_reports_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_business_reports_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      order_counteroffers: {
        Row: {
          amount: number
          created_at: string
          driver_id: string
          expires_at: string
          id: string
          order_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          driver_id: string
          expires_at?: string
          id?: string
          order_id: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          driver_id?: string
          expires_at?: string
          id?: string
          order_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_counteroffers_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_counteroffers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_incidents: {
        Row: {
          created_at: string
          driver_id: string
          id: string
          kind: string
          note: string | null
          order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          driver_id: string
          id?: string
          kind: string
          note?: string | null
          order_id: string
        }
        Update: {
          created_at?: string
          driver_id?: string
          id?: string
          kind?: string
          note?: string | null
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_incidents_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_incidents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string | null
          id: string
          note: string | null
          order_id: string
          price_at_order: number
          product_id: string
          product_name: string | null
          quantity: number
          selected_modifiers: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          note?: string | null
          order_id: string
          price_at_order: number
          product_id: string
          product_name?: string | null
          quantity?: number
          selected_modifiers?: NonNullable<Json>
        }
        Update: {
          created_at?: string | null
          id?: string
          note?: string | null
          order_id?: string
          price_at_order?: number
          product_id?: string
          product_name?: string | null
          quantity?: number
          selected_modifiers?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      order_offers: {
        Row: {
          closed_at: string | null
          driver_id: string
          expires_at: string
          offered_at: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          driver_id: string
          expires_at?: string
          offered_at?: string
          order_id: string
        }
        Update: {
          closed_at?: string | null
          driver_id?: string
          expires_at?: string
          offered_at?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_offers_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_pins: {
        Row: {
          attempts: number
          locked_until: string | null
          order_id: string
          pin: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          locked_until?: string | null
          order_id: string
          pin: string
        }
        Update: {
          attempts?: number
          locked_until?: string | null
          order_id?: string
          pin?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_pins_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_push_reminders: {
        Row: {
          order_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          order_id: string
          sent_at?: string
        }
        Update: {
          order_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_push_reminders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_reviews: {
        Row: {
          business_id: string | null
          business_rating: number | null
          client_id: string
          comment: string | null
          created_at: string
          driver_id: string | null
          driver_rating: number | null
          order_id: string
          title: string | null
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          business_rating?: number | null
          client_id: string
          comment?: string | null
          created_at?: string
          driver_id?: string | null
          driver_rating?: number | null
          order_id: string
          title?: string | null
        }
        Update: {
          business_id?: string | null
          business_rating?: number | null
          client_id?: string
          comment?: string | null
          created_at?: string
          driver_id?: string | null
          driver_rating?: number | null
          order_id?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_reviews_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_reviews_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_reviews_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          client_says_received_at: string | null
          accepted_at: string | null
          address_id: string | null
          advance_collected_at: string | null
          allowed_vehicles: string[] | null
          business_id: string | null
          cancellation_reason: string | null
          cancelled_by: string | null
          client_id: string
          client_name: string | null
          client_phone: string | null
          created_at: string | null
          delivered_at: string | null
          delivery_address_text: string
          delivery_cost: number
          delivery_location: NonNullable<Json>
          delivery_municipality_key: string | null
          deposit_amount: number
          deposit_due_at: string | null
          deposit_paid_at: string | null
          deposit_proof_url: string | null
          deposit_refund: string | null
          deposit_refund_due_at: string | null
          deposit_refunded_at: string | null
          deposit_reported_at: string | null
          cash_handed_at: string | null
          cash_confirmed_at: string | null
          cash_report_open_at: string | null
          driver_fee: number
          driver_fee_extra: number
          driver_id: string | null
          driver_type: string | null
          duration_minutes: number | null
          errand_description: string | null
          errand_payment: string | null
          errand_type: string | null
          expires_at: string | null
          free_shipping: boolean
          fulfillment: string
          id: string
          in_transit_at: string | null
          kind: string
          min_vehicle: string | null
          no_show: boolean
          driver_notes: string | null
          notes: string | null
          offer_until: string | null
          payment_status: string
          pickup_address: string | null
          pickup_location: Json | null
          pickup_municipality_key: string | null
          pin_released_at: string | null
          pin_required: boolean
          platform_fee: number
          proposal_expires_at: string | null
          proposal_note: string | null
          proposed_for: string | null
          refund_evidence_url: string | null
          report_available_at: string | null
          request_id: string | null
          scheduled_for: string | null
          service_place: string | null
          shipping_credit: number
          shipping_sponsor: string | null
          status: string
          subtotal: number
          total: number
          total_is_estimate: boolean
          updated_at: string | null
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_says_received_at?: string | null
          accepted_at?: string | null
          address_id?: string | null
          advance_collected_at?: string | null
          allowed_vehicles?: string[] | null
          business_id?: string | null
          cancellation_reason?: string | null
          cancelled_by?: string | null
          client_id: string
          client_name?: string | null
          client_phone?: string | null
          created_at?: string | null
          delivered_at?: string | null
          delivery_address_text: string
          delivery_cost: number
          delivery_location: NonNullable<Json>
          delivery_municipality_key?: string | null
          deposit_amount?: number
          deposit_due_at?: string | null
          deposit_paid_at?: string | null
          deposit_proof_url?: string | null
          deposit_refund?: string | null
          deposit_refund_due_at?: string | null
          deposit_refunded_at?: string | null
          deposit_reported_at?: string | null
          cash_handed_at?: string | null
          cash_confirmed_at?: string | null
          cash_report_open_at?: string | null
          driver_fee?: number
          driver_fee_extra?: number
          driver_id?: string | null
          driver_type?: string | null
          duration_minutes?: number | null
          errand_description?: string | null
          errand_payment?: string | null
          errand_type?: string | null
          expires_at?: string | null
          free_shipping?: boolean
          fulfillment?: string
          id?: string
          in_transit_at?: string | null
          kind?: string
          min_vehicle?: string | null
          no_show?: boolean
          driver_notes?: string | null
          notes?: string | null
          offer_until?: string | null
          payment_status?: string
          pickup_address?: string | null
          pickup_location?: Json | null
          pickup_municipality_key?: string | null
          pin_released_at?: string | null
          pin_required?: boolean
          platform_fee: number
          proposal_expires_at?: string | null
          proposal_note?: string | null
          proposed_for?: string | null
          refund_evidence_url?: string | null
          report_available_at?: string | null
          request_id?: string | null
          scheduled_for?: string | null
          service_place?: string | null
          shipping_credit?: number
          shipping_sponsor?: string | null
          status?: string
          subtotal: number
          total: number
          total_is_estimate?: boolean
          updated_at?: string | null
          vehicle_id?: string | null
        }
        Update: {
          client_says_received_at?: string | null
          accepted_at?: string | null
          address_id?: string | null
          advance_collected_at?: string | null
          allowed_vehicles?: string[] | null
          business_id?: string | null
          cancellation_reason?: string | null
          cancelled_by?: string | null
          client_id?: string
          client_name?: string | null
          client_phone?: string | null
          created_at?: string | null
          delivered_at?: string | null
          delivery_address_text?: string
          delivery_cost?: number
          delivery_location?: NonNullable<Json>
          delivery_municipality_key?: string | null
          deposit_amount?: number
          deposit_due_at?: string | null
          deposit_paid_at?: string | null
          deposit_proof_url?: string | null
          deposit_refund?: string | null
          deposit_refund_due_at?: string | null
          deposit_refunded_at?: string | null
          deposit_reported_at?: string | null
          cash_handed_at?: string | null
          cash_confirmed_at?: string | null
          cash_report_open_at?: string | null
          driver_fee?: number
          driver_fee_extra?: number
          driver_id?: string | null
          driver_type?: string | null
          duration_minutes?: number | null
          errand_description?: string | null
          errand_payment?: string | null
          errand_type?: string | null
          expires_at?: string | null
          free_shipping?: boolean
          fulfillment?: string
          id?: string
          in_transit_at?: string | null
          kind?: string
          min_vehicle?: string | null
          no_show?: boolean
          driver_notes?: string | null
          notes?: string | null
          offer_until?: string | null
          payment_status?: string
          pickup_address?: string | null
          pickup_location?: Json | null
          pickup_municipality_key?: string | null
          pin_released_at?: string | null
          pin_required?: boolean
          platform_fee?: number
          proposal_expires_at?: string | null
          proposal_note?: string | null
          proposed_for?: string | null
          refund_evidence_url?: string | null
          report_available_at?: string | null
          request_id?: string | null
          scheduled_for?: string | null
          service_place?: string | null
          shipping_credit?: number
          shipping_sponsor?: string | null
          status?: string
          subtotal?: number
          total?: number
          total_is_estimate?: boolean
          updated_at?: string | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_address_id_fkey"
            columns: ["address_id"]
            isOneToOne: false
            referencedRelation: "user_addresses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_municipality_key_fkey"
            columns: ["delivery_municipality_key"]
            isOneToOne: false
            referencedRelation: "mx_zones"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "orders_min_vehicle_fkey"
            columns: ["min_vehicle"]
            isOneToOne: false
            referencedRelation: "vehicle_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_pickup_municipality_key_fkey"
            columns: ["pickup_municipality_key"]
            isOneToOne: false
            referencedRelation: "mx_zones"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "orders_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "driver_vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          description: string
          key: string
          updated_at: string
          value: number
        }
        ComputedFields: never
        Insert: {
          description: string
          key: string
          updated_at?: string
          value: number
        }
        Update: {
          description?: string
          key?: string
          updated_at?: string
          value?: number
        }
        Relationships: []
      }
      product_cross_sell_groups: {
        Row: {
          created_at: string
          id: string
          is_available: boolean
          name: string
          origin_product_id: string
          position: number | null
          visualization_type: Database["public"]["Enums"]["section_visualization_type"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_available?: boolean
          name: string
          origin_product_id: string
          position?: number | null
          visualization_type?: Database["public"]["Enums"]["section_visualization_type"]
        }
        Update: {
          created_at?: string
          id?: string
          is_available?: boolean
          name?: string
          origin_product_id?: string
          position?: number | null
          visualization_type?: Database["public"]["Enums"]["section_visualization_type"]
        }
        Relationships: [
          {
            foreignKeyName: "product_cross_sell_groups_origin_product_id_fkey"
            columns: ["origin_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_cross_sell_items: {
        Row: {
          created_at: string
          group_id: string
          id: string
          override_price: number | null
          position: number | null
          suggested_product_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          override_price?: number | null
          position?: number | null
          suggested_product_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          override_price?: number | null
          position?: number | null
          suggested_product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_cross_sell_items_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "product_cross_sell_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_cross_sell_items_suggested_product_id_fkey"
            columns: ["suggested_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_modifiers: {
        Row: {
          modifier_group_id: string
          position: number
          product_id: string
        }
        ComputedFields: never
        Insert: {
          modifier_group_id: string
          position?: number
          product_id: string
        }
        Update: {
          modifier_group_id?: string
          position?: number
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_modifiers_modifier_group_id_fkey"
            columns: ["modifier_group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_modifiers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_sections: {
        Row: {
          created_at: string
          position: number
          product_id: string
          section_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          position?: number
          product_id: string
          section_id: string
        }
        Update: {
          created_at?: string
          position?: number
          product_id?: string
          section_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_sections_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_sections_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          business_id: string
          calories: number | null
          compare_at_price: number | null
          created_at: string
          description: string | null
          duration_minutes: number | null
          id: string
          image_url: string | null
          is_available: boolean
          kind: string
          max_per_order: number | null
          name: string
          price: number
          price_type: string
          allow_note: boolean
          show_image: boolean
          sold_out_until: string | null
          stock: number | null
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          calories?: number | null
          compare_at_price?: number | null
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          id?: string
          image_url?: string | null
          is_available?: boolean
          kind?: string
          max_per_order?: number | null
          name: string
          price?: number
          price_type?: string
          allow_note?: boolean
          show_image?: boolean
          sold_out_until?: string | null
          stock?: number | null
          tags?: string[]
          updated_at?: string
        }
        Update: {
          business_id?: string
          calories?: number | null
          compare_at_price?: number | null
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          id?: string
          image_url?: string | null
          is_available?: boolean
          kind?: string
          max_per_order?: number | null
          name?: string
          price?: number
          price_type?: string
          allow_note?: boolean
          show_image?: boolean
          sold_out_until?: string | null
          stock?: number | null
          tags?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      push_receipts_pending: {
        Row: {
          created_at: string
          ticket_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ticket_id: string
          token: string
        }
        Update: {
          created_at?: string
          ticket_id?: string
          token?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      sections: {
        Row: {
          business_id: string | null
          created_at: string | null
          description: string | null
          id: string
          is_available: boolean | null
          name: string
          position: number | null
          schedule: Json | null
          scroll_direction: string
          updated_at: string | null
          visualization_type: Database["public"]["Enums"]["section_visualization_type"]
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_available?: boolean | null
          name: string
          position?: number | null
          schedule?: Json | null
          scroll_direction?: string
          updated_at?: string | null
          visualization_type?: Database["public"]["Enums"]["section_visualization_type"]
        }
        Update: {
          business_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_available?: boolean | null
          name?: string
          position?: number | null
          schedule?: Json | null
          scroll_direction?: string
          updated_at?: string | null
          visualization_type?: Database["public"]["Enums"]["section_visualization_type"]
        }
        Relationships: [
          {
            foreignKeyName: "menu_sections_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      service_reports: {
        Row: {
          admin_note: string | null
          business_id: string
          client_id: string
          created_at: string
          id: string
          order_id: string
          reason: string
          resolved_at: string | null
          sanction_amount: number
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          business_id: string
          client_id: string
          created_at?: string
          id?: string
          order_id: string
          reason: string
          resolved_at?: string | null
          sanction_amount?: number
          status?: string
        }
        Update: {
          admin_note?: string | null
          business_id?: string
          client_id?: string
          created_at?: string
          id?: string
          order_id?: string
          reason?: string
          resolved_at?: string | null
          sanction_amount?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_reports_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_link_codes: {
        Row: {
          code: string
          expires_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          expires_at: string
          user_id: string
        }
        Update: {
          code?: string
          expires_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_link_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_addresses: {
        Row: {
          address: string
          address_parts: Json | null
          created_at: string | null
          id: string
          is_default: boolean
          location: NonNullable<Json>
          municipality_key: string | null
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          address_parts?: Json | null
          created_at?: string | null
          id?: string
          is_default?: boolean
          location: NonNullable<Json>
          municipality_key?: string | null
          name: string
          user_id: string
        }
        Update: {
          address?: string
          address_parts?: Json | null
          created_at?: string | null
          id?: string
          is_default?: boolean
          location?: NonNullable<Json>
          municipality_key?: string | null
          name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_addresses_municipality_key_fkey"
            columns: ["municipality_key"]
            isOneToOne: false
            referencedRelation: "mx_zones"
            referencedColumns: ["key"]
          },
        ]
      }
      user_notifications: {
        Row: {
          body: string
          created_at: string
          data: NonNullable<Json>
          id: string
          read_at: string | null
          title: string
          type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          read_at?: string | null
          title: string
          type?: string | null
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          read_at?: string | null
          title?: string
          type?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          approval: string
          created_at: string
          reject_reason: string | null
          reviewed_at: string | null
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approval?: string
          created_at?: string
          reject_reason?: string | null
          reviewed_at?: string | null
          role: string
          status?: string
          user_id: string
        }
        Update: {
          approval?: string
          created_at?: string
          reject_reason?: string | null
          reviewed_at?: string | null
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          fcm_token: string | null
          id: string
          last_active_business_id: string | null
          name: string | null
          notification_prefs: NonNullable<Json>
          phone: string | null
          role: string | null
          status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          fcm_token?: string | null
          id: string
          last_active_business_id?: string | null
          name?: string | null
          notification_prefs?: NonNullable<Json>
          phone?: string | null
          role?: string | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          fcm_token?: string | null
          id?: string
          last_active_business_id?: string | null
          name?: string | null
          notification_prefs?: NonNullable<Json>
          phone?: string | null
          role?: string | null
          status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      vehicle_types: {
        Row: {
          active: boolean
          allows_freight: boolean
          description: string
          icon: string
          id: string
          label: string
          rank: number
          requires_plate: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allows_freight?: boolean
          description?: string
          icon?: string
          id: string
          label: string
          rank: number
          requires_plate?: boolean
        }
        Update: {
          active?: boolean
          allows_freight?: boolean
          description?: string
          icon?: string
          id?: string
          label?: string
          rank?: number
          requires_plate?: boolean
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      errand_extras_get: {
        Args: { p_order: string }
        Returns: Json
      }
      errand_wait: {
        Args: { p_order: string; p_action: string; p_minutes?: number; p_photo?: string; p_location?: Json }
        Returns: undefined
      }
      driver_report_load: {
        Args: { p_order: string; p_photo: string; p_note: string }
        Returns: undefined
      }
      client_confirm_received: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      billing_summary: {
        Args: { p_business?: string }
        Returns: Json
      }
      submit_payment_receipt: {
        Args: { p_amount: number; p_image_path: string; p_business?: string }
        Returns: string
      }
      business_fee_offer: {
        Args: { p_business: string }
        Returns: {
          percent: number
          ends_at: string | null
        }[]
      }
      accept_independent_order: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      account_deletion_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      account_has_role: {
        Args: { p_role: string; p_user: string }
        Returns: boolean
      }
      admin_log: {
        Args: {
          p_action: string
          p_detail?: Json
          p_id: string
          p_type: string
        }
        Returns: undefined
      }
      admin_open_service_reports: {
        Args: Record<PropertyKey, never>
        Returns: {
          business_id: string
          business_name: string
          client_name: string
          client_phone: string
          created_at: string
          deposit_amount: number
          deposit_refund: string
          order_id: string
          reason: string
          refund_evidence_url: string
          report_id: string
        }[]
      }
      admin_pending_businesses: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          created_at: string
          id: string
          name: string
          owner_id: string
          owner_name: string
          phone: string
        }[]
      }
      admin_register_business_payment: {
        Args: { p_amount: number; p_business: string }
        Returns: undefined
      }
      admin_reinstate_business: {
        Args: { p_business: string }
        Returns: undefined
      }
      admin_resolve_service_report: {
        Args: {
          p_note: string
          p_report: string
          p_sanction?: number
          p_suspend?: boolean
          p_upheld: boolean
        }
        Returns: undefined
      }
      admin_service_revenue: {
        Args: { p_from: string; p_to: string }
        Returns: {
          appointments: number
          business_id: string
          business_name: string
          commission: number
          deposits: number
        }[]
      }
      admin_set_business_status: {
        Args: { p_business_id: string; p_status: string }
        Returns: undefined
      }
      admin_set_setting: {
        Args: { p_key: string; p_value: number }
        Returns: undefined
      }
      admin_set_user_status: {
        Args: { p_status: string; p_user_id: string }
        Returns: undefined
      }
      app_admin_adjust_balance: {
        Args: { p_amount: number; p_business: string; p_note: string }
        Returns: undefined
      }
      app_admin_audit: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          action: string
          admin_name: string
          created_at: string
          detail: Json
          id: string
          target_id: string
          target_type: string
        }[]
      }
      app_admin_business_detail: { Args: { p_id: string }; Returns: Json }
      app_admin_business_staff: { Args: { p_business: string }; Returns: Json }
      app_admin_businesses: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_sort?: string
          p_status?: string
        }
        Returns: {
          address: string
          category: string
          created_at: string
          id: string
          is_open: boolean
          logo_url: string
          name: string
          owner_email: string
          owner_id: string
          owner_name: string
          phone: string
          rating: number
          status: string
          total_orders: number
          weekly_debt: number
        }[]
      }
      app_admin_client_reports: {
        Args: { p_limit?: number; p_offset?: number; p_status?: string }
        Returns: {
          action: string
          admin_note: string
          business_id: string
          business_name: string
          client_id: string
          client_name: string
          client_phone: string
          created_at: string
          evidence_urls: string[]
          order_id: string
          prior_upheld: number
          reason: string
          report_id: string
          resolved_at: string
          scheduled_for: string
          status: string
        }[]
      }
      app_admin_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      app_admin_driver_requests: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          approval: string
          created_at: string
          email: string
          name: string
          phone: string
          reject_reason: string
          user_id: string
          vehicles: string
        }[]
      }
      app_admin_ledger: {
        Args: { p_business: string; p_limit?: number; p_offset?: number }
        Returns: {
          amount: number
          balance_after: number
          created_at: string
          id: string
          kind: string
          note: string
          order_id: string
        }[]
      }
      app_admin_municipality_fees: {
        Args: Record<PropertyKey, never>
        Returns: {
          delivery_minutes: number
          fee_kind: string
          fee_max: number
          fee_min: number
          fee_value: number
          grace_percent: number
          municipality_a: string
          municipality_b: string
          needed: boolean
          updated_at: string
        }[]
      }
      app_admin_orders: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
        }
        Returns: {
          business_name: string
          client_name: string
          created_at: string
          driver_name: string
          fulfillment: string
          id: string
          kind: string
          payment_status: string
          platform_fee: number
          status: string
          total: number
        }[]
      }
      app_admin_register_payment: {
        Args: { p_amount: number; p_id: string }
        Returns: undefined
      }
      app_admin_reinstate_business: {
        Args: { p_id: string }
        Returns: undefined
      }
      app_admin_reports: {
        Args: { p_limit?: number; p_offset?: number; p_status?: string }
        Returns: {
          admin_note: string
          business_id: string
          business_name: string
          client_name: string
          client_phone: string
          created_at: string
          deposit_amount: number
          deposit_refund: string
          order_id: string
          reason: string
          refund_evidence_url: string
          report_id: string
          resolved_at: string
          sanction_amount: number
          status: string
        }[]
      }
      app_admin_resolve_client_report: {
        Args: {
          p_action?: string
          p_id: string
          p_note: string
          p_upheld: boolean
        }
        Returns: undefined
      }
      app_admin_resolve_report: {
        Args: {
          p_id: string
          p_note: string
          p_sanction?: number
          p_suspend?: boolean
          p_upheld: boolean
        }
        Returns: undefined
      }
      app_admin_revenue: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      app_admin_review_driver: {
        Args: { p_approve: boolean; p_reason?: string; p_user: string }
        Returns: undefined
      }
      app_admin_save_category: {
        Args: {
          p_active: boolean
          p_group_id: string
          p_id: string
          p_label: string
          p_modes: string[]
          p_places: string[]
          p_position: number
        }
        Returns: undefined
      }
      app_admin_save_group: {
        Args: {
          p_active: boolean
          p_id: string
          p_position: number
          p_title: string
        }
        Returns: undefined
      }
      app_admin_save_vehicle: {
        Args: {
          p_active: boolean
          p_allows_freight: boolean
          p_description: string
          p_icon: string
          p_id: string
          p_label: string
          p_rank: number
          p_requires_plate: boolean
        }
        Returns: undefined
      }
      app_admin_send_push: {
        Args: {
          p_audience: string
          p_body: string
          p_roles: string[]
          p_title: string
          p_users: string[]
        }
        Returns: number
      }
      app_admin_set_business_status: {
        Args: { p_id: string; p_status: string }
        Returns: undefined
      }
      app_admin_set_free_shipping_sponsor: {
        Args: { p_business: string; p_sponsor: string }
        Returns: undefined
      }
      app_admin_set_municipality_fee: {
        Args: {
          p_a: string
          p_b: string
          p_grace?: number
          p_kind: string
          p_max?: number
          p_min?: number
          p_minutes?: number
          p_value?: number
        }
        Returns: undefined
      }
      app_admin_set_setting: {
        Args: { p_key: string; p_value: number }
        Returns: undefined
      }
      app_admin_set_staff_limit: {
        Args: { p_business: string; p_limit: number }
        Returns: undefined
      }
      app_admin_set_staff_status: {
        Args: { p_link: string; p_note?: string; p_suspend: boolean }
        Returns: undefined
      }
      app_admin_set_user_status: {
        Args: { p_id: string; p_role?: string; p_status: string }
        Returns: undefined
      }
      app_admin_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          description: string
          key: string
          updated_at: string
          value: number
        }[]
      }
      app_admin_user_detail: {
        Args: { p_id: string }
        Returns: {
          avatar_url: string
          created_at: string
          email: string
          id: string
          is_online: boolean
          name: string
          orders_count: number
          phone: string
          role: string
          status: string
        }[]
      }
      app_admin_user_roles: {
        Args: { p_id: string }
        Returns: {
          approval: string
          role: string
          status: string
        }[]
      }
      app_admin_users: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_role?: string
          p_search?: string
          p_status?: string
        }
        Returns: {
          avatar_url: string
          created_at: string
          driver_approval: string
          email: string
          id: string
          is_online: boolean
          name: string
          orders_count: number
          phone: string
          role: string
          roles: string[]
          status: string
        }[]
      }
      app_admin_warn_business: {
        Args: { p_business: string; p_link?: string; p_message: string }
        Returns: undefined
      }
      apply_opening_schedule: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      assert_admin: { Args: Record<PropertyKey, never>; Returns: undefined }
      available_independents: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      book_service: {
        Args: {
          p_address: string
          p_business: string
          p_items: Json
          p_location: Json
          p_notes?: string
          p_place: string
          p_request_id?: string
          p_scheduled_for: string
        }
        Returns: string
      }
      business_assign_least_busy: {
        Args: { p_order_id: string }
        Returns: string
      }
      business_complete_service: {
        Args: { p_final_amount?: number; p_order_id: string }
        Returns: undefined
      }
      business_confirm_refund: {
        Args: { p_evidence_url: string; p_order_id: string }
        Returns: undefined
      }
      business_fee: { Args: { p_subtotal: number }; Returns: number }
      business_ids_with_catalog: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      business_mark_no_show: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      business_notify_targets: {
        Args: { p_business: string; p_fallback?: string; p_topic: string }
        Returns: string[]
      }
      business_propose_reschedule: {
        Args: { p_at: string; p_note?: string; p_order_id: string }
        Returns: undefined
      }
      business_confirm_cash: {
        Args: { p_orders: string[] }
        Returns: number
      }
      business_release_delivery_pin: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      business_report_client: {
        Args: {
          p_evidence_urls: string[]
          p_order_id: string
          p_reason: string
        }
        Returns: string
      }
      business_report_transit_problem: {
        Args: {
          p_action?: string
          p_kind: string
          p_note?: string
          p_order_id: string
        }
        Returns: undefined
      }
      business_reschedule_service: {
        Args: { p_at: string; p_order_id: string }
        Returns: undefined
      }
      business_review_summary: {
        Args: { p_business_id: string }
        Returns: {
          average: number
          stars: Json
          total: number
        }[]
      }
      business_reviews: {
        Args: { p_business_id: string; p_limit?: number }
        Returns: {
          comment: string
          created_at: string
          id: string
          rating: number
          reviewer: string
          title: string
        }[]
      }
      business_serves: {
        Args: { p_business: string; p_key: string }
        Returns: boolean
      }
      business_set_deposit_paid: {
        Args: { p_order_id: string; p_paid: boolean }
        Returns: undefined
      }
      business_set_hours: {
        Args: {
          p_auto_schedule: boolean
          p_business_id: string
          p_opening_hours: Json
        }
        Returns: undefined
      }
      business_set_open: {
        Args: { p_business_id: string; p_open: boolean }
        Returns: undefined
      }
      business_set_staff_access: {
        Args: {
          p_link_id: string
          p_notify: Json
          p_permissions: Json
          p_schedule?: Json
        }
        Returns: undefined
      }
      can_read_business: { Args: { p_business: string }; Returns: boolean }
      can_read_private_media: { Args: { p_name: string }; Returns: boolean }
      can_write_media: { Args: { p_name: string }; Returns: boolean }
      cancel_errand: {
        Args: { p_order_id: string; p_reason: string }
        Returns: undefined
      }
      client_cancel_service: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: string
      }
      client_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          address_parts: Json | null
          autoAssignDrivers: boolean
          autoAssignIndependents: boolean
          autoSchedule: boolean
          category: string | null
          coverUrl: string | null
          createdAt: string | null
          deactivatedFrom: string | null
          delivery_vehicles: string[] | null
          deliveryCost: number | null
          deposit_amount: number
          deposit_hold_minutes: number
          deposit_refund_days: number
          deposit_required: boolean
          description: string | null
          free_shipping_min: number | null
          free_shipping_sponsor: string
          fulfillment_modes: string[]
          id: string
          isOpen: boolean | null
          lastPaymentDate: string | null
          location: Json | null
          logoUrl: string | null
          max_staff: number
          minOrder: number
          municipality_key: string | null
          name: string
          openingHours: NonNullable<Json>
          own_delivery_pricing: boolean
          ownerId: string
          paymentDeadline: string | null
          phone: string
          plan: string | null
          platformFee: number | null
          prepTimeMinutes: number
          rating: number | null
          require_delivery_pin: boolean
          service_capacity: number
          service_places: string[]
          service_slot_minutes: number
          service_strikes_from: string | null
          status: string | null
          timezone: string
          totalOrders: number | null
          updatedAt: string | null
          weeklyDebt: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "businesses"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      client_report_deposit: {
        Args: { p_order_id: string; p_proof_url: string }
        Returns: undefined
      }
      client_report_service: {
        Args: { p_order_id: string; p_reason: string }
        Returns: string
      }
      client_respond_counteroffer: {
        Args: { p_accept: boolean; p_counteroffer_id: string }
        Returns: undefined
      }
      client_respond_reschedule: {
        Args: { p_accept: boolean; p_order_id: string }
        Returns: string
      }
      confirm_delivery: {
        Args: { p_order_id: string; p_pin?: string }
        Returns: boolean
      }
      create_errand: {
        Args: {
          p_advance: number
          p_delivery_address: string
          p_delivery_address_id?: string
          p_delivery_location: Json
          p_description: string
          p_fee: number
          p_min_vehicle?: string
          p_payment: string
          p_pickup_address: string
          p_pickup_location: Json
          p_pickup_municipality?: string
          p_request_id?: string
          p_wait_max?: number
          p_freight?: Json
          p_freight_photos?: string[]
          p_type: string
        }
        Returns: string
      }
      delete_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      delivery_fee_hints: {
        Args: { p_address_id?: string; p_business_ids: string[] }
        Returns: {
          business_id: string
          fee_kind: string
          fee_max: number
          fee_min: number
          fee_value: number
          unavailable: boolean
        }[]
      }
      delivery_pin_required: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      delivery_pricing: {
        Args: {
          p_business: string
          p_dest: Json
          p_dest_key?: string
          p_fulfillment: string
          p_subtotal: number
        }
        Returns: {
          delivery_cost: number
          driver_fee: number
          free_shipping: boolean
          sponsor: string
          surcharge: number
        }[]
      }
      delivery_quote: {
        Args: {
          p_address_id?: string
          p_business: string
          p_dest?: Json
          p_fulfillment: string
          p_subtotal: number
        }
        Returns: {
          delivery_cost: number
          free_shipping: boolean
          surcharge: number
          unavailable: string
        }[]
      }
      discard_empty_order: { Args: { p_order_id: string }; Returns: undefined }
      driver_assert_can_take_order: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      report_cash_problem: {
        Args: { p_kind: string; p_note?: string; p_order_id: string }
        Returns: undefined
      }
      driver_hand_cash: {
        Args: { p_orders: string[] }
        Returns: number
      }
      driver_collect_advance: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      driver_counteroffer: {
        Args: { p_amount: number; p_order_id: string }
        Returns: undefined
      }
      driver_covers_order: {
        Args: { p_driver: string; p_order: string }
        Returns: boolean
      }
      driver_delete_vehicle: { Args: { p_id: string }; Returns: undefined }
      driver_heartbeat: { Args: Record<PropertyKey, never>; Returns: undefined }
      driver_offers: {
        Args: { p_order_id?: string }
        Returns: {
          allowed_vehicles: string[]
          business_address: string
          business_id: string
          business_location: Json
          business_logo_url: string
          business_name: string
          business_phone: string
          created_at: string
          delivery_area: string
          delivery_cost: number
          delivery_distance_km: number
          driver_fee: number
          errand_description: string
          errand_payment: string
          errand_type: string
          free_shipping: boolean
          id: string
          items: Json
          kind: string
          min_vehicle: string
          my_counteroffer: number
          offer_expires_at: string
          subtotal: number
          total: number
          updated_at: string
        }[]
      }
      driver_on_shift: { Args: { p_driver_id: string }; Returns: boolean }
      driver_presence_ttl: { Args: Record<PropertyKey, never>; Returns: string }
      driver_rating: {
        Args: Record<PropertyKey, never>
        Returns: {
          average: number
          total: number
        }[]
      }
      driver_release_order: {
        Args: { p_order_id: string; p_reason: string }
        Returns: undefined
      }
      driver_report_problem: {
        Args: { p_kind: string; p_note?: string; p_order_id: string }
        Returns: undefined
      }
      driver_save_vehicle: {
        Args: {
          p_brand: string
          p_color: string
          p_id: string
          p_model: string
          p_photo_url: string
          p_plate: string
          p_type: string
        }
        Returns: string
      }
      driver_set_active_vehicle: { Args: { p_id: string }; Returns: undefined }
      driver_set_vehicle_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      driver_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      driver_vehicle_ok:
        | { Args: { p_driver_id: string; p_min: string }; Returns: boolean }
        | {
            Args: { p_allowed: string[]; p_driver_id: string; p_min: string }
            Returns: boolean
          }
      driver_withdraw_counteroffer: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      duplicate_modifier_group: {
        Args: { p_group_id: string }
        Returns: string
      }
      duplicate_product: { Args: { p_product_id: string }; Returns: string }
      ensure_my_role: { Args: { p_role: string }; Returns: undefined }
      errand_counter_ttl: { Args: Record<PropertyKey, never>; Returns: string }
      errand_type_label: { Args: { p_type: string }; Returns: string }
      expire_errands: { Args: Record<PropertyKey, never>; Returns: number }
      expire_pending_orders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_reschedule_proposals: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_stale_drivers: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      expire_uncovered_offers: {
        Args: { p_driver: string }
        Returns: undefined
      }
      expire_unpaid_deposits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      generate_driver_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_staff_code: { Args: Record<PropertyKey, never>; Returns: string }
      geo_distance_km: { Args: { a: Json; b: Json }; Returns: number }
      has_business_permission: {
        Args: { bid: string; perm: string }
        Returns: boolean
      }
      has_role: { Args: { p_role: string; p_user: string }; Returns: boolean }
      invite_driver_by_code: {
        Args: { p_business_id: string; p_code: string }
        Returns: string
      }
      invite_existing_driver: {
        Args: { p_business_id: string; p_driver_id: string }
        Returns: string
      }
      invite_staff_by_code: {
        Args: { p_business_id: string; p_code: string }
        Returns: string
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_business_member: { Args: { bid: string }; Returns: boolean }
      is_business_owner: { Args: { bid: string }; Returns: boolean }
      is_driver: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_on_shift: {
        Args: { p_schedule: Json; p_timezone: string }
        Returns: boolean
      }
      ledger_add: {
        Args: {
          p_amount: number
          p_business: string
          p_kind: string
          p_note?: string
          p_order: string
        }
        Returns: undefined
      }
      log_business_activity: {
        Args: {
          p_action: string
          p_business: string
          p_detail?: Json
          p_order?: string
        }
        Returns: undefined
      }
      municipality_key: { Args: { p_parts: Json }; Returns: string }
      my_order_pin: { Args: { p_order_id: string }; Returns: string }
      my_scope_key: { Args: Record<PropertyKey, never>; Returns: string }
      my_shift_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          business_id: string
          on_shift: boolean
        }[]
      }
      no_independent_reason: { Args: { p_order: string }; Returns: string }
      offer_open_orders_to_driver: {
        Args: { p_driver_id: string }
        Returns: undefined
      }
      offer_order_to_independents: {
        Args: { p_order_id: string; p_price?: number }
        Returns: number
      }
      offer_to_independents: { Args: { p_order_id: string }; Returns: number }
      offer_ttl: { Args: Record<PropertyKey, never>; Returns: string }
      order_accept_timeout: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      order_reminder_lead: { Args: Record<PropertyKey, never>; Returns: string }
      order_route_text: { Args: { p_order: string }; Returns: string }
      pick_auto_driver: { Args: { p_business_id: string }; Returns: string }
      platform_setting: { Args: { p_key: string }; Returns: number }
      private_media_kind: { Args: { p_name: string }; Returns: string }
      rate_order: {
        Args: {
          p_business_rating: number
          p_comment?: string
          p_driver_rating: number
          p_order_id: string
          p_title?: string
        }
        Returns: undefined
      }
      register_push_token: {
        Args: { p_platform: string; p_token: string }
        Returns: undefined
      }
      remind_expiring_orders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      respond_driver_invitation: {
        Args: { p_accept: boolean; p_id: string }
        Returns: undefined
      }
      respond_staff_invitation: {
        Args: { p_accept: boolean; p_link_id: string }
        Returns: undefined
      }
      restore_order_stock: { Args: { p_order_id: string }; Returns: undefined }
      send_push: {
        Args: {
          p_body: string
          p_data?: Json
          p_title: string
          p_user_ids: string[]
        }
        Returns: undefined
      }
      send_test_push: { Args: Record<PropertyKey, never>; Returns: number }
      service_commission: { Args: { p_deposit: number }; Returns: number }
      service_deposit_refundable: {
        Args: { p_at: string; p_business: string }
        Returns: boolean
      }
      service_free_slots: {
        Args: { p_business: string; p_day: string; p_duration?: number }
        Returns: string[]
      }
      service_slot_free: {
        Args: {
          p_at: string
          p_business: string
          p_duration?: number
          p_exclude?: string
        }
        Returns: boolean
      }
      set_business_active: {
        Args: { p_active: boolean; p_business_id: string }
        Returns: undefined
      }
      set_default_address: { Args: { p_id: string }; Returns: undefined }
      set_product_sold_out: {
        Args: { p_product_id: string; p_sold_out: boolean }
        Returns: undefined
      }
      swap_sections_position: {
        Args: {
          current_id: string
          current_pos: number
          target_id: string
          target_pos: number
        }
        Returns: undefined
      }
      timezone_for_state: { Args: { p_state: string }; Returns: string }
      update_business_driver: {
        Args: { p_link_id: string; p_paused: boolean; p_schedule: Json }
        Returns: undefined
      }
      user_scope_key: { Args: { p_user: string }; Returns: string }
      valid_opening_hours: { Args: { p: Json }; Returns: boolean }
      valid_schedule: { Args: { p: Json }; Returns: boolean }
      vehicle_rank: { Args: { p_type: string }; Returns: number }
      within_opening_hours: {
        Args: { p_at?: string; p_hours: Json; p_timezone: string }
        Returns: boolean
      }
      zone_label: { Args: { p_key: string }; Returns: string }
      zone_norm: { Args: { p_text: string }; Returns: string }
      zone_pair_fee: {
        Args: { p_a: string; p_b: string; p_subtotal: number }
        Returns: number
      }
    }
    Enums: {
      section_visualization_type: "list" | "grid"
      visualization_type: "list" | "grid"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      section_visualization_type: ["list", "grid"],
      visualization_type: ["list", "grid"],
    },
  },
} as const
