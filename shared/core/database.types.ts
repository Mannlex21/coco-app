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
      service_blocks: {
        Row: {
          id: string
          business_id: string
          starts_at: string
          duration_minutes: number
          note: string | null
          created_at: string
        }
        Insert: {
          business_id: string
          starts_at: string
          duration_minutes: number
          note?: string | null
        }
        Update: {
          note?: string | null
        }
        Relationships: []
      }
      account_deletion_requests: {
        Row: {
          app: string
          created_at: string
          email: string
          handled_at: string | null
          handled_note: string | null
          id: string
          reason: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          app: string
          created_at?: string
          email: string
          handled_at?: string | null
          handled_note?: string | null
          id?: string
          reason?: string | null
          status?: string
        }
        Update: {
          app?: string
          created_at?: string
          email?: string
          handled_at?: string | null
          handled_note?: string | null
          id?: string
          reason?: string | null
          status?: string
        }
        Relationships: []
      }
      admin_access_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          reject_reason: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          reject_reason?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          reject_reason?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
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
          alcohol_allowed: boolean
          accepts_card: boolean
          address: string
          address_parts: Json | null
          approved_at: string | null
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
          preorder_deposit_percent: number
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
          alcohol_allowed?: boolean
          accepts_card?: boolean
          address: string
          address_parts?: Json | null
          approved_at?: string | null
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
          preorder_deposit_percent?: number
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
          alcohol_allowed?: boolean
          accepts_card?: boolean
          address?: string
          address_parts?: Json | null
          approved_at?: string | null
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
          preorder_deposit_percent?: number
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
      cash_reports: {
        Row: {
          admin_note: string | null
          created_at: string
          id: string
          kind: string
          note: string | null
          order_id: string
          reporter_id: string
          reporter_role: string
          resolved_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          order_id: string
          reporter_id: string
          reporter_role: string
          resolved_at?: string | null
          status?: string
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          order_id?: string
          reporter_id?: string
          reporter_role?: string
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_reports_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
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
      driver_current_location: {
        Row: {
          driver_id: string
          lat: number
          lng: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          driver_id: string
          lat: number
          lng: number
          updated_at?: string
        }
        Update: {
          driver_id?: string
          lat?: number
          lng?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_current_location_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_ledger: {
        Row: {
          amount: number
          created_at: string
          driver_id: string
          id: string
          kind: string
          note: string | null
          order_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          driver_id: string
          id?: string
          kind: string
          note?: string | null
          order_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          driver_id?: string
          id?: string
          kind?: string
          note?: string | null
          order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "driver_ledger_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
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
      driver_payment_info: {
        Row: {
          accepts_card: boolean
          account_holder: string | null
          bank_name: string | null
          clabe: string | null
          driver_id: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepts_card?: boolean
          account_holder?: string | null
          bank_name?: string | null
          clabe?: string | null
          driver_id: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          accepts_card?: boolean
          account_holder?: string | null
          bank_name?: string | null
          clabe?: string | null
          driver_id?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_payment_info_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: true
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
      errand_cancel_reasons: {
        Row: {
          active: boolean
          code: string
          label: string
          position: number
          rule: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          label: string
          position?: number
          rule: string
        }
        Update: {
          active?: boolean
          code?: string
          label?: string
          position?: number
          rule?: string
        }
        Relationships: []
      }
      errand_extras: {
        Row: {
          arrival_location: Json | null
          arrival_photo: string | null
          charged: number
          ended_at: string | null
          freight: Json | null
          freight_photos: string[] | null
          order_id: string
          started_at: string | null
          wait_max_minutes: number | null
          wait_reported_at: string | null
          wait_requested: number | null
          warned_at: string | null
        }
        ComputedFields: never
        Insert: {
          arrival_location?: Json | null
          arrival_photo?: string | null
          charged?: number
          ended_at?: string | null
          freight?: Json | null
          freight_photos?: string[] | null
          order_id: string
          started_at?: string | null
          wait_max_minutes?: number | null
          wait_reported_at?: string | null
          wait_requested?: number | null
          warned_at?: string | null
        }
        Update: {
          arrival_location?: Json | null
          arrival_photo?: string | null
          charged?: number
          ended_at?: string | null
          freight?: Json | null
          freight_photos?: string[] | null
          order_id?: string
          started_at?: string | null
          wait_max_minutes?: number | null
          wait_reported_at?: string | null
          wait_requested?: number | null
          warned_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "errand_extras_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      errand_reports: {
        Row: {
          created_at: string
          driver_id: string | null
          id: string
          note: string
          order_id: string
          reason: string
          resolved_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          driver_id?: string | null
          id?: string
          note: string
          order_id: string
          reason: string
          resolved_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          driver_id?: string | null
          id?: string
          note?: string
          order_id?: string
          reason?: string
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "errand_reports_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "errand_reports_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      errand_stops: {
        Row: {
          address: string
          done_at: string | null
          location: Json | null
          order_id: string
          place: string
          position: number
        }
        ComputedFields: never
        Insert: {
          address: string
          done_at?: string | null
          location?: Json | null
          order_id: string
          place: string
          position: number
        }
        Update: {
          address?: string
          done_at?: string | null
          location?: Json | null
          order_id?: string
          place?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "errand_stops_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      errand_types: {
        Row: {
          active: boolean
          allows_wait: boolean
          description: string
          extra_stop_fee: number
          icon: string
          id: string
          label: string
          max_minutes: number
          max_stops: number
          min_fee: number
          position: number
          route: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allows_wait?: boolean
          description?: string
          extra_stop_fee?: number
          icon?: string
          id: string
          label: string
          max_minutes?: number
          max_stops?: number
          min_fee: number
          position?: number
          route?: string
        }
        Update: {
          active?: boolean
          allows_wait?: boolean
          description?: string
          extra_stop_fee?: number
          icon?: string
          id?: string
          label?: string
          max_minutes?: number
          max_stops?: number
          min_fee?: number
          position?: number
          route?: string
        }
        Relationships: []
      }
      fee_config: {
        Row: {
          account_holder: string | null
          bank_name: string | null
          clabe: string | null
          id: boolean
          launch_date: string | null
          launch_paused: boolean
          welcome_until: string | null
        }
        ComputedFields: never
        Insert: {
          account_holder?: string | null
          bank_name?: string | null
          clabe?: string | null
          id?: boolean
          launch_date?: string | null
          launch_paused?: boolean
          welcome_until?: string | null
        }
        Update: {
          account_holder?: string | null
          bank_name?: string | null
          clabe?: string | null
          id?: boolean
          launch_date?: string | null
          launch_paused?: boolean
          welcome_until?: string | null
        }
        Relationships: []
      }
      fee_promotions: {
        Row: {
          audience: string
          batch_id: string | null
          business_id: string | null
          created_at: string
          driver_id: string | null
          ends_at: string
          filter_label: string | null
          id: string
          note: string | null
          percent: number
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          batch_id?: string | null
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          ends_at: string
          filter_label?: string | null
          id?: string
          note?: string | null
          percent: number
          starts_at?: string
        }
        Update: {
          audience?: string
          batch_id?: string | null
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          ends_at?: string
          filter_label?: string | null
          id?: string
          note?: string | null
          percent?: number
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_promotions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_promotions_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_statements: {
        Row: {
          amount: number
          business_id: string | null
          created_at: string
          driver_id: string | null
          due_at: string
          id: string
          settled_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          due_at: string
          id?: string
          settled_at?: string | null
        }
        Update: {
          amount?: number
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          due_at?: string
          id?: string
          settled_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fee_statements_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_statements_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_strikes: {
        Row: {
          business_id: string | null
          created_at: string
          driver_id: string | null
          id: string
          order_id: string | null
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          order_id?: string | null
        }
        Update: {
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fee_strikes_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_strikes_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_strikes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      gateway_payments: {
        Row: {
          amount: number
          business_id: string | null
          created_at: string
          driver_id: string | null
          payment_id: string
          reversed_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          payment_id: string
          reversed_at?: string | null
        }
        Update: {
          amount?: number
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          payment_id?: string
          reversed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gateway_payments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gateway_payments_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      load_reports: {
        Row: {
          created_at: string
          driver_id: string
          id: string
          note: string
          order_id: string
          photo_path: string
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          driver_id: string
          id?: string
          note: string
          order_id: string
          photo_path: string
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          driver_id?: string
          id?: string
          note?: string
          order_id?: string
          photo_path?: string
          reviewed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "load_reports_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "load_reports_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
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
          image_url: string | null
          is_available: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          extra_price?: number | null
          id?: string
          image_url?: string | null
          is_available?: boolean
          name: string
        }
        Update: {
          business_id?: string
          extra_price?: number | null
          id?: string
          image_url?: string | null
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
          center_lat: number | null
          center_lng: number | null
          distance_km: number | null
          inegi_code: string | null
          key: string | null
          locality: string | null
          municipality_key: string
          population: number | null
          zone_warn_km: number | null
        }
        ComputedFields: never
        Insert: {
          center_lat?: number | null
          center_lng?: number | null
          distance_km?: number | null
          inegi_code?: string | null
          key?: never
          locality?: string | null
          municipality_key: string
          population?: number | null
          zone_warn_km?: number | null
        }
        Update: {
          center_lat?: number | null
          center_lng?: number | null
          distance_km?: number | null
          inegi_code?: string | null
          key?: never
          locality?: string | null
          municipality_key?: string
          population?: number | null
          zone_warn_km?: number | null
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
          attachment_label: string | null
          attachment_paths: string[]
          attachment_units: NonNullable<Json>
          created_at: string | null
          id: string
          note: string | null
          order_id: string
          price_at_order: number
          product_id: string
          product_name: string | null
          quantity: number
          selected_modifiers: NonNullable<Json>
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_label?: string | null
          attachment_paths?: string[]
          attachment_units?: NonNullable<Json>
          created_at?: string | null
          id?: string
          note?: string | null
          order_id: string
          price_at_order: number
          product_id: string
          product_name?: string | null
          quantity?: number
          selected_modifiers?: NonNullable<Json>
          variant_id?: string | null
        }
        Update: {
          attachment_label?: string | null
          attachment_paths?: string[]
          attachment_units?: NonNullable<Json>
          created_at?: string | null
          id?: string
          note?: string | null
          order_id?: string
          price_at_order?: number
          product_id?: string
          product_name?: string | null
          quantity?: number
          selected_modifiers?: NonNullable<Json>
          variant_id?: string | null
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
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_location_crumbs: {
        Row: {
          created_at: string
          id: number
          lat: number
          lng: number
          order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          lat: number
          lng: number
          order_id: string
        }
        Update: {
          created_at?: string
          id?: never
          lat?: number
          lng?: number
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_location_crumbs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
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
      order_payments: {
        Row: {
          amount: number
          created_at: string
          error: string | null
          mp_fee: number
          mp_payment_id: string
          order_id: string
          refunded_amount: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          error?: string | null
          mp_fee?: number
          mp_payment_id: string
          order_id: string
          refunded_amount?: number
          status: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          error?: string | null
          mp_fee?: number
          mp_payment_id?: string
          order_id?: string
          refunded_amount?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_payments_order_id_fkey"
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
          has_alcohol: boolean
          accepted_at: string | null
          address_id: string | null
          advance_collected_at: string | null
          allowed_vehicles: string[] | null
          assigned_at: string | null
          attachment_path: string | null
          auto_closed_at: string | null
          business_id: string | null
          cancel_requested_at: string | null
          cancellation_reason: string | null
          cancelled_by: string | null
          card_amount: number | null
          card_due_at: string | null
          card_paid_at: string | null
          cash_confirmed_at: string | null
          cash_handed_at: string | null
          cash_report_open_at: string | null
          client_id: string
          client_name: string | null
          client_phone: string | null
          client_says_received_at: string | null
          created_at: string | null
          delivered_at: string | null
          delivered_location: Json | null
          delivery_address_text: string
          delivery_cost: number
          delivery_location: NonNullable<Json>
          delivery_municipality_key: string | null
          delivery_reference: string | null
          deposit_amount: number
          deposit_due_at: string | null
          deposit_paid_at: string | null
          deposit_proof_url: string | null
          deposit_refund: string | null
          deposit_refund_due_at: string | null
          deposit_refunded_at: string | null
          deposit_reported_at: string | null
          driver_fee: number
          driver_fee_extra: number
          driver_id: string | null
          driver_notes: string | null
          driver_type: string | null
          duration_minutes: number | null
          errand_description: string | null
          errand_min_fee: number | null
          errand_payment: string | null
          errand_type: string | null
          expires_at: string | null
          free_shipping: boolean
          fulfillment: string
          id: string
          in_transit_at: string | null
          kind: string
          min_vehicle: string | null
          needs_review: boolean
          no_driver_at: string | null
          no_show: boolean
          notes: string | null
          offer_until: string | null
          payment_method: string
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
          route_snapshot: Json | null
          scheduled_for: string | null
          service_place: string | null
          shipping_credit: number
          shipping_sponsor: string | null
          started_at: string | null
          stamp_discount: number
          status: string
          subtotal: number
          total: number
          total_is_estimate: boolean
          updated_at: string | null
          use_reward: boolean
          vehicle_id: string | null
        }
        ComputedFields: never
        Insert: {
          has_alcohol?: boolean
          accepted_at?: string | null
          address_id?: string | null
          advance_collected_at?: string | null
          allowed_vehicles?: string[] | null
          assigned_at?: string | null
          attachment_path?: string | null
          auto_closed_at?: string | null
          business_id?: string | null
          cancel_requested_at?: string | null
          cancellation_reason?: string | null
          cancelled_by?: string | null
          card_amount?: number | null
          card_due_at?: string | null
          card_paid_at?: string | null
          cash_confirmed_at?: string | null
          cash_handed_at?: string | null
          cash_report_open_at?: string | null
          client_id: string
          client_name?: string | null
          client_phone?: string | null
          client_says_received_at?: string | null
          created_at?: string | null
          delivered_at?: string | null
          delivered_location?: Json | null
          delivery_address_text: string
          delivery_cost: number
          delivery_location: NonNullable<Json>
          delivery_municipality_key?: string | null
          delivery_reference?: string | null
          deposit_amount?: number
          deposit_due_at?: string | null
          deposit_paid_at?: string | null
          deposit_proof_url?: string | null
          deposit_refund?: string | null
          deposit_refund_due_at?: string | null
          deposit_refunded_at?: string | null
          deposit_reported_at?: string | null
          driver_fee?: number
          driver_fee_extra?: number
          driver_id?: string | null
          driver_notes?: string | null
          driver_type?: string | null
          duration_minutes?: number | null
          errand_description?: string | null
          errand_min_fee?: number | null
          errand_payment?: string | null
          errand_type?: string | null
          expires_at?: string | null
          free_shipping?: boolean
          fulfillment?: string
          id?: string
          in_transit_at?: string | null
          kind?: string
          min_vehicle?: string | null
          needs_review?: boolean
          no_driver_at?: string | null
          no_show?: boolean
          notes?: string | null
          offer_until?: string | null
          payment_method?: string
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
          route_snapshot?: Json | null
          scheduled_for?: string | null
          service_place?: string | null
          shipping_credit?: number
          shipping_sponsor?: string | null
          started_at?: string | null
          stamp_discount?: number
          status?: string
          use_reward?: boolean
          subtotal: number
          total: number
          total_is_estimate?: boolean
          updated_at?: string | null
          vehicle_id?: string | null
        }
        Update: {
          has_alcohol?: boolean
          accepted_at?: string | null
          address_id?: string | null
          advance_collected_at?: string | null
          allowed_vehicles?: string[] | null
          assigned_at?: string | null
          attachment_path?: string | null
          auto_closed_at?: string | null
          business_id?: string | null
          cancel_requested_at?: string | null
          cancellation_reason?: string | null
          cancelled_by?: string | null
          card_amount?: number | null
          card_due_at?: string | null
          card_paid_at?: string | null
          cash_confirmed_at?: string | null
          cash_handed_at?: string | null
          cash_report_open_at?: string | null
          client_id?: string
          client_name?: string | null
          client_phone?: string | null
          client_says_received_at?: string | null
          created_at?: string | null
          delivered_at?: string | null
          delivered_location?: Json | null
          delivery_address_text?: string
          delivery_cost?: number
          delivery_location?: NonNullable<Json>
          delivery_municipality_key?: string | null
          delivery_reference?: string | null
          deposit_amount?: number
          deposit_due_at?: string | null
          deposit_paid_at?: string | null
          deposit_proof_url?: string | null
          deposit_refund?: string | null
          deposit_refund_due_at?: string | null
          deposit_refunded_at?: string | null
          deposit_reported_at?: string | null
          driver_fee?: number
          driver_fee_extra?: number
          driver_id?: string | null
          driver_notes?: string | null
          driver_type?: string | null
          duration_minutes?: number | null
          errand_description?: string | null
          errand_min_fee?: number | null
          errand_payment?: string | null
          errand_type?: string | null
          expires_at?: string | null
          free_shipping?: boolean
          fulfillment?: string
          id?: string
          in_transit_at?: string | null
          kind?: string
          min_vehicle?: string | null
          needs_review?: boolean
          no_driver_at?: string | null
          no_show?: boolean
          notes?: string | null
          offer_until?: string | null
          payment_method?: string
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
          route_snapshot?: Json | null
          scheduled_for?: string | null
          service_place?: string | null
          shipping_credit?: number
          shipping_sponsor?: string | null
          started_at?: string | null
          stamp_discount?: number
          status?: string
          use_reward?: boolean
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
            foreignKeyName: "orders_errand_type_fkey"
            columns: ["errand_type"]
            isOneToOne: false
            referencedRelation: "errand_types"
            referencedColumns: ["id"]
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
      payment_receipts: {
        Row: {
          admin_note: string | null
          amount: number
          business_id: string | null
          created_at: string
          driver_id: string | null
          id: string
          image_path: string
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          amount: number
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          image_path: string
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          admin_note?: string | null
          amount?: number
          business_id?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          image_path?: string
          reviewed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_receipts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_receipts_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      kitchen_settings: {
        Row: {
          business_id: string
          late_min: number
          table_count: number
          warn_min: number
        }
        Insert: {
          business_id: string
          late_min?: number
          table_count?: number
          warn_min?: number
        }
        Update: {
          business_id?: string
          late_min?: number
          table_count?: number
          warn_min?: number
        }
        Relationships: []
      }
      kitchen_screens: {
        Row: {
          business_id: string | null
          id: string
          last_seen_at: string | null
          linked_at: string | null
          name: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      staff_devices: {
        Row: {
          business_id: string
          created_at: string
          device: string
          user_id: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      staff_invites: {
        Row: {
          business_id: string
          claimed_at: string | null
          code: string
          expires_at: string
          name: string
          notify: Json
          permissions: Json
        }
        Insert: never
        Update: never
        Relationships: []
      }
      platform_settings: {
        Row: {
          description: string
          key: string
          kind: string | null
          label: string | null
          max_value: number | null
          min_value: number | null
          updated_at: string
          value: number
        }
        ComputedFields: never
        Insert: {
          description: string
          key: string
          kind?: string | null
          label?: string | null
          max_value?: number | null
          min_value?: number | null
          updated_at?: string
          value: number
        }
        Update: {
          description?: string
          key?: string
          kind?: string | null
          label?: string | null
          max_value?: number | null
          min_value?: number | null
          updated_at?: string
          value?: number
        }
        Relationships: []
      }
      pre_registrations: {
        Row: {
          business_name: string | null
          city: string
          comments: string | null
          created_at: string
          email: string | null
          id: string
          kind: string
          locality: string | null
          name: string
          offer: string | null
          phone: string
          postal_code: string | null
          status: string
          vehicle: string | null
        }
        ComputedFields: never
        Insert: {
          business_name?: string | null
          city: string
          comments?: string | null
          created_at?: string
          email?: string | null
          id?: string
          kind: string
          locality?: string | null
          name: string
          offer?: string | null
          phone: string
          postal_code?: string | null
          status?: string
          vehicle?: string | null
        }
        Update: {
          business_name?: string | null
          city?: string
          comments?: string | null
          created_at?: string
          email?: string | null
          id?: string
          kind?: string
          locality?: string | null
          name?: string
          offer?: string | null
          phone?: string
          postal_code?: string | null
          status?: string
          vehicle?: string | null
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
      product_variants: {
        Row: {
          id: string
          image_url: string | null
          is_available: boolean
          position: number
          price: number | null
          product_id: string
          stock: number | null
          value1: string
          value2: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          image_url?: string | null
          is_available?: boolean
          position?: number
          price?: number | null
          product_id: string
          stock?: number | null
          value1: string
          value2?: string | null
        }
        Update: {
          id?: string
          image_url?: string | null
          is_available?: boolean
          position?: number
          price?: number | null
          product_id?: string
          stock?: number | null
          value1?: string
          value2?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          is_alcohol: boolean
          allow_note: boolean
          attachment_count: string
          attachment_kind: string | null
          attachment_label: string | null
          attachment_required: boolean
          business_id: string
          calories: number | null
          compare_at_price: number | null
          created_at: string
          description: string | null
          duration_minutes: number | null
          extra_images: string[]
          id: string
          image_url: string | null
          is_available: boolean
          kind: string
          lead_time_hours: number | null
          max_per_order: number | null
          name: string
          price: number
          price_tiers: NonNullable<Json>
          price_type: string
          sale_unit: string
          show_image: boolean
          sold_out_until: string | null
          stock: number | null
          tags: string[]
          unit_step: number
          updated_at: string
          variant_names: string[]
        }
        ComputedFields: never
        Insert: {
          is_alcohol?: boolean
          allow_note?: boolean
          attachment_count?: string
          attachment_kind?: string | null
          attachment_label?: string | null
          attachment_required?: boolean
          business_id: string
          calories?: number | null
          compare_at_price?: number | null
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          extra_images?: string[]
          id?: string
          image_url?: string | null
          is_available?: boolean
          kind?: string
          lead_time_hours?: number | null
          max_per_order?: number | null
          name: string
          price?: number
          price_tiers?: NonNullable<Json>
          price_type?: string
          sale_unit?: string
          show_image?: boolean
          sold_out_until?: string | null
          stock?: number | null
          tags?: string[]
          unit_step?: number
          updated_at?: string
          variant_names?: string[]
        }
        Update: {
          is_alcohol?: boolean
          allow_note?: boolean
          attachment_count?: string
          attachment_kind?: string | null
          attachment_label?: string | null
          attachment_required?: boolean
          business_id?: string
          calories?: number | null
          compare_at_price?: number | null
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          extra_images?: string[]
          id?: string
          image_url?: string | null
          is_available?: boolean
          kind?: string
          lead_time_hours?: number | null
          max_per_order?: number | null
          name?: string
          price?: number
          price_tiers?: NonNullable<Json>
          price_type?: string
          sale_unit?: string
          show_image?: boolean
          sold_out_until?: string | null
          stock?: number | null
          tags?: string[]
          unit_step?: number
          updated_at?: string
          variant_names?: string[]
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
          app: string | null
          platform: string
          token: string
          tone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app?: string | null
          platform: string
          token: string
          tone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          app?: string | null
          platform?: string
          token?: string
          tone?: string | null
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
      stamp_cards: {
        Row: {
          active: boolean
          business_id: string
          expiry_months: number
          min_purchase: number
          reward_amount: number
          reward_product_id: string | null
          reward_type: string
          stamps: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          business_id: string
          expiry_months?: number
          min_purchase?: number
          reward_amount?: number
          reward_product_id?: string | null
          reward_type?: string
          stamps?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          business_id?: string
          expiry_months?: number
          min_purchase?: number
          reward_amount?: number
          reward_product_id?: string | null
          reward_type?: string
          stamps?: number
          updated_at?: string
        }
        Relationships: []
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
          app: string | null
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
          app?: string | null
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
          app?: string | null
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
          approved_at: string | null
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
          approved_at?: string | null
          created_at?: string
          reject_reason?: string | null
          reviewed_at?: string | null
          role: string
          status?: string
          user_id: string
        }
        Update: {
          approval?: string
          approved_at?: string | null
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
          adult_confirmed_at: string | null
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
          adult_confirmed_at?: string | null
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
          adult_confirmed_at?: string | null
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
      kitchen_feed: { Args: { p_token: string }; Returns: Json }
      kitchen_item_set: {
        Args: { p_item: string; p_order: string; p_state: string; p_token: string }
        Returns: undefined
      }
      kitchen_order_done: {
        Args: { p_done: boolean; p_items?: string[]; p_order: string; p_token: string }
        Returns: undefined
      }
      staff_invite_create: {
        Args: { p_business: string; p_name: string; p_permissions: Json }
        Returns: Json
      }
      staff_invite_relink: {
        Args: { p_link_id: string }
        Returns: Json
      }
      kitchen_screen_link: {
        Args: { p_business: string; p_code: string; p_name: string }
        Returns: boolean
      }
      kitchen_screen_new: { Args: never; Returns: Json }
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
      ad_banner_quote: { Args: { p_business: string }; Returns: Json }
      ad_banner_submit: { Args: { p_business: string; p_title: string; p_body: string; p_cta: string; p_image_url: string; p_starts_on: string; p_weeks: number; p_offer_until: string }; Returns: string }
      ad_campaign_save: { Args: { p_business: string; p_active: boolean; p_budget: number }; Returns: undefined }
      ad_campaign_summary: { Args: { p_business: string }; Returns: Json }
      ad_click: { Args: { p_business: string; p_banner?: string }; Returns: undefined }
      ad_home_banners: { Args: Record<PropertyKey, never>; Returns: Json }
      ad_my_banners: { Args: { p_business: string }; Returns: Json }
      ad_seen: { Args: { p_banners?: string[]; p_sponsored?: string[] }; Returns: undefined }
      ad_sponsored: { Args: { p_wide: boolean; p_ids: string[]; p_search?: boolean }; Returns: string[] }
      ad_statement: { Args: { p_business: string }; Returns: Json }
      ad_store_event: { Args: { p_business: string; p_type: string; p_transaction: string; p_amount?: number }; Returns: string }
      app_admin_ad_banners: { Args: Record<PropertyKey, never>; Returns: Json }
      app_admin_review_ad: { Args: { p_id: string; p_approve: boolean; p_reason?: string }; Returns: string }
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
      app_admin_access_requests: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          avatar_url: string
          created_at: string
          email: string
          name: string
          reject_reason: string
          status: string
          user_id: string
        }[]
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
      app_admin_bank: { Args: Record<PropertyKey, never>; Returns: Json }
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
      app_admin_card_payments: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          amount: number
          business_credit: number
          business_name: string
          client_name: string
          created_at: string
          driver_credit: number
          mp_fee: number
          order_id: string
          order_status: string
          payment_id: string
          platform_fee: number
          status: string
        }[]
      }
      app_admin_card_refunds: {
        Args: { p_all?: boolean; p_limit?: number; p_offset?: number }
        Returns: {
          amount: number
          business_name: string
          client_name: string
          client_phone: string
          created_at: string
          error: string
          order_id: string
          payment_id: string
          status: string
          updated_at: string
        }[]
      }
      app_admin_cash_reports: {
        Args: { p_limit?: number; p_offset?: number; p_status?: string }
        Returns: {
          admin_note: string
          business_name: string
          cash_due: number
          cash_handed_at: string
          created_at: string
          delivered_at: string
          driver_fee: number
          driver_name: string
          kind: string
          note: string
          order_id: string
          report_id: string
          reporter_role: string
          resolved_at: string
          status: string
          total: number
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
      app_admin_create_promotion: {
        Args: {
          p_audience: string
          p_business_id?: string
          p_driver_id?: string
          p_ends: string
          p_filter?: string
          p_note?: string
          p_percent: number
          p_starts: string
          p_value?: number
        }
        Returns: string
      }
      app_admin_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      app_admin_driver_reports: {
        Args: Record<PropertyKey, never>
        Returns: {
          client_name: string
          driver_name: string
          happened_at: string
          id: string
          kind: string
          note: string
          order_id: string
          photo: string
        }[]
      }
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
      app_admin_end_promotion: { Args: { p_id: string }; Returns: undefined }
      app_admin_fee_alerts: {
        Args: Record<PropertyKey, never>
        Returns: {
          happened_at: string
          kind: string
          name: string
          order_id: string
          total: number
        }[]
      }
      app_admin_launch_date: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      app_admin_launch_paused: {
        Args: Record<PropertyKey, never>
        Returns: boolean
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
      app_admin_notice_prefs: {
        Args: Record<PropertyKey, never>
        Returns: Json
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
          needs_review: boolean
          payment_status: string
          platform_fee: number
          review_distance_m: number
          payment_method: string
          pin_required: boolean
          pin_released: boolean
          own_driver: boolean
          pin_confirmed: boolean
          liability: string
          status: string
          total: number
        }[]
      }
      app_admin_chargebacks: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount: number
          business_name: string
          charged: number
          created_at: string
          driver_name: string
          mp_detail: string
          order_id: string
          payment_id: string
          status: string
          suggested: string
        }[]
      }
      app_admin_resolve_chargeback: {
        Args: { p_payment_id: string; p_who: string }
        Returns: string
      }
      app_admin_payment_receipts: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount: number
          balance: number
          created_at: string
          id: string
          image_path: string
          is_driver: boolean
          name: string
        }[]
      }
      app_admin_payouts: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_holder: string
          amount: number
          bank_name: string
          clabe: string
          id: string
          is_driver: boolean
          name: string
        }[]
      }
      app_admin_promo_count: {
        Args: { p_audience: string; p_filter: string; p_value: number }
        Returns: number
      }
      app_admin_promotions: {
        Args: Record<PropertyKey, never>
        Returns: {
          audience: string
          business_id: string
          driver_id: string
          ends_at: string
          filter_label: string
          id: string
          note: string
          percent: number
          starts_at: string
          target_name: string
          targets: number
        }[]
      }
      app_admin_register_payment: {
        Args: { p_amount: number; p_id: string }
        Returns: undefined
      }
      app_admin_register_payout: {
        Args: {
          p_amount: number
          p_id: string
          p_is_driver: boolean
          p_reference: string
        }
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
      app_admin_resolve_cash_report: {
        Args: { p_id: string; p_note: string; p_settled: boolean }
        Returns: undefined
      }
      app_admin_resolve_review_report: {
        Args: { p_remove: boolean; p_review_id: string }
        Returns: undefined
      }
      app_admin_review_reports: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          author_name: string
          business_name: string
          comment: string
          created_at: string
          reasons: string
          reports: number
          review_id: string
          title: string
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
      app_admin_resolve_errand_report: {
        Args: { p_cancel: boolean; p_id: string }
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
      app_admin_retry_refund: {
        Args: { p_payment_id: string }
        Returns: undefined
      }
      app_admin_revenue: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      app_admin_review_access: {
        Args: { p_approve: boolean; p_reason?: string; p_user: string }
        Returns: undefined
      }
      app_admin_review_driver: {
        Args: { p_approve: boolean; p_reason?: string; p_user: string }
        Returns: undefined
      }
      app_admin_review_load: {
        Args: { p_id: string; p_uphold: boolean }
        Returns: undefined
      }
      app_admin_review_receipt: {
        Args: { p_approve: boolean; p_id: string; p_note?: string }
        Returns: undefined
      }
      app_admin_save_cancel_reason: {
        Args: {
          p_active: boolean
          p_code: string
          p_label: string
          p_position: number
          p_rule: string
        }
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
      app_admin_save_errand_type: {
        Args: {
          p_active: boolean
          p_allows_wait: boolean
          p_description: string
          p_extra_stop_fee: number
          p_icon: string
          p_id: string
          p_label: string
          p_max_minutes: number
          p_max_stops: number
          p_min_fee: number
          p_position: number
          p_route: string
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
      app_admin_set_bank: {
        Args: { p_clabe: string; p_holder: string; p_name: string }
        Returns: undefined
      }
      app_admin_set_business_status: {
        Args: { p_id: string; p_status: string }
        Returns: undefined
      }
      app_admin_set_free_shipping_sponsor: {
        Args: { p_business: string; p_sponsor: string }
        Returns: undefined
      }
      app_admin_set_launch_date: {
        Args: { p_date: string }
        Returns: undefined
      }
      app_admin_set_launch_paused: {
        Args: { p_paused: boolean }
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
      app_admin_set_notice: {
        Args: { p_on: boolean; p_type: string }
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
      app_admin_set_welcome_until: {
        Args: { p_date: string }
        Returns: undefined
      }
      app_admin_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          description: string
          key: string
          kind: string
          label: string
          max_value: number
          min_value: number
          updated_at: string
          value: number
        }[]
      }
      app_admin_transfer_business: {
        Args: { p_business: string; p_email: string }
        Returns: number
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
      alcohol_confirmation_needed: {
        Args: { p_products: string[] }
        Returns: boolean
      }
      app_admin_alcohol: {
        Args: { p_allowed?: boolean; p_business: string }
        Returns: boolean
      }
      confirm_adult: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      app_admin_warn_business: {
        Args: { p_business: string; p_link?: string; p_message: string }
        Returns: undefined
      }
      app_admin_welcome_until: {
        Args: Record<PropertyKey, never>
        Returns: string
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
      billing_balance: {
        Args: { p_business: string; p_driver: string }
        Returns: number
      }
      billing_blocked: {
        Args: { p_business: string; p_driver: string }
        Returns: boolean
      }
      billing_daily: { Args: Record<PropertyKey, never>; Returns: undefined }
      billing_gateway_payment: {
        Args: {
          p_amount: number
          p_business: string
          p_driver: string
          p_payment_id: string
          p_reversed?: boolean
        }
        Returns: boolean
      }
      billing_settle: {
        Args: { p_business: string; p_driver: string }
        Returns: undefined
      }
      billing_summary: { Args: { p_business?: string }; Returns: Json }
      billing_weekly_cut: { Args: Record<PropertyKey, never>; Returns: number }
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
          p_use_reward?: boolean
        }
        Returns: string
      }
      business_assign_least_busy: {
        Args: { p_order_id: string }
        Returns: string
      }
      business_cancel_respond: {
        Args: { p_accept: boolean; p_order: string }
        Returns: undefined
      }
      business_complete_service: {
        Args: { p_final_amount?: number; p_order_id: string }
        Returns: undefined
      }
      business_confirm_cash: { Args: { p_orders: string[] }; Returns: number }
      business_confirm_refund: {
        Args: { p_evidence_url: string; p_order_id: string }
        Returns: undefined
      }
      business_fee: { Args: { p_subtotal: number }; Returns: number }
      business_fee_offer: {
        Args: { p_business: string }
        Returns: {
          ends_at: string
          percent: number
        }[]
      }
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
          driver_name: string
          driver_rating: number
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
        Args: { p_code?: string; p_order_id: string; p_reason: string }
        Returns: string
      }
      client_cancel_order: {
        Args: { p_code?: string; p_order: string; p_reason?: string }
        Returns: string
      }
      client_cancel_service: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: string
      }
      business_has_drivers: {
        Args: { p_business: string; p_order?: string }
        Returns: boolean
      }
      business_record_no_drivers: {
        Args: { p_order_id: string }
        Returns: boolean
      }
      card_chargeback: {
        Args: { p_detail: string; p_payment_id: string }
        Returns: string
      }
      client_confirm_received: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      search_catalog_ids: {
        Args: { p_business: string; p_kind: string; p_term: string }
        Returns: string[]
      }
      search_businesses_and_products: {
        Args: { p_term: string }
        Returns: {
          business_id: string
          score: number
          matches: string[]
        }[]
      }
      client_search: {
        Args: { p_term: string }
        Returns: {
          business_id: string
          matches: string[]
        }[]
      }
      client_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepts_card: boolean
          alcohol_allowed: boolean
          address: string
          address_parts: Json | null
          approved_at: string | null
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
          preorder_deposit_percent: number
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
      client_report_errand: {
        Args: { p_note: string; p_order: string }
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
      close_stale_orders: { Args: Record<PropertyKey, never>; Returns: number }
      confirm_delivery: {
        Args: { p_order_id: string; p_pin?: string }
        Returns: boolean
      }
      create_errand: {
        Args: {
          p_advance: number
          p_card?: boolean
          p_delivery_address: string
          p_delivery_address_id?: string
          p_delivery_location: Json
          p_description: string
          p_fee: number
          p_freight?: Json
          p_freight_photos?: string[]
          p_min_vehicle?: string
          p_payment: string
          p_pickup_address: string
          p_pickup_location: Json
          p_pickup_municipality?: string
          p_places?: Json
          p_request_id?: string
          p_return?: boolean
          p_type: string
          p_wait_max?: number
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
      driver_errand_advance: {
        Args: { p_order: string; p_position: number }
        Returns: undefined
      }
      driver_errand_cancel_respond: {
        Args: { p_accept: boolean; p_order: string }
        Returns: undefined
      }
      driver_errand_start: { Args: { p_order: string }; Returns: undefined }
      driver_hand_cash: { Args: { p_orders: string[] }; Returns: number }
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
          payment_method: string
          subtotal: number
          total: number
          updated_at: string
        }[]
      }
      driver_on_shift: { Args: { p_driver_id: string }; Returns: boolean }
      driver_reject_offer: {
        Args: { p_order_id: string }
        Returns: undefined
      }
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
      driver_report_load: {
        Args: { p_note: string; p_order: string; p_photo: string }
        Returns: undefined
      }
      driver_report_location: {
        Args: { p_lat: number; p_lng: number }
        Returns: boolean
      }
      client_release_errand_pin: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      driver_report_pin_problem: {
        Args: { p_note: string; p_order: string }
        Returns: undefined
      }
      driver_report_problem: {
        Args: { p_kind: string; p_note?: string; p_order_id: string }
        Returns: undefined
      }
      block_service_time: {
        Args: { p_at: string; p_business: string; p_duration: number; p_note?: string }
        Returns: undefined
      }
      block_review_author: {
        Args: { p_review_id: string }
        Returns: undefined
      }
      unblock_service_time: {
        Args: { p_id: string }
        Returns: undefined
      }
      report_content: {
        Args: { p_business: string; p_product?: string; p_reason: string }
        Returns: undefined
      }
      report_review: {
        Args: { p_reason: string; p_review_id: string }
        Returns: undefined
      }
      driver_reviews: {
        Args: { p_limit?: number }
        Returns: {
          average: number
          comment: string
          created_on: string
          id: string
          rating: number
          stars: number[]
          total: number
        }[]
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
      duplicate_product_extras: {
        Args: { p_from: string; p_to: string }
        Returns: undefined
      }
      ensure_my_role: { Args: { p_role: string }; Returns: undefined }
      errand_add_report: {
        Args: {
          p_driver: string
          p_note: string
          p_order: string
          p_reason: string
        }
        Returns: undefined
      }
      errand_counter_ttl: { Args: Record<PropertyKey, never>; Returns: string }
      errand_deadline: { Args: { p_order: string }; Returns: string }
      errand_driver_online: { Args: { p_pickup: string; p_delivery: string }; Returns: boolean }
      errand_extras_get: { Args: { p_order: string }; Returns: Json }
      errand_party: { Args: { p_order: string }; Returns: string }
      errand_trail: { Args: { p_order: string }; Returns: Json }
      errand_trip: { Args: { p_order: string }; Returns: Json }
      errand_type_label: { Args: { p_type: string }; Returns: string }
      errand_wait: {
        Args: {
          p_action: string
          p_location?: Json
          p_minutes?: number
          p_order: string
          p_photo?: string
        }
        Returns: undefined
      }
      errand_wait_close: { Args: { p_order: string }; Returns: number }
      errand_wait_warn: { Args: Record<PropertyKey, never>; Returns: undefined }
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
      expire_unpaid_card_orders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_unpaid_deposits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fee_add_strike: {
        Args: { p_business: string; p_driver: string; p_order: string }
        Returns: number
      }
      fee_after_offers: {
        Args: { p_business: string; p_driver: string; p_fee: number }
        Returns: number
      }
      fee_offers: {
        Args: { p_business: string; p_driver: string }
        Returns: {
          ends_at: string
          percent: number
        }[]
      }
      generate_driver_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_staff_code: { Args: Record<PropertyKey, never>; Returns: string }
      geo_distance_km: { Args: { a: Json; b: Json }; Returns: number }
      geo_distance_m: { Args: { a: Json; b: Json }; Returns: number }
      geo_valid: { Args: { p: Json }; Returns: boolean }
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
      my_stamp_cards: { Args: { p_business?: string }; Returns: Json }
      my_profile: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Tables"]["users"]["Row"][]
        SetofOptions: {
          from: "*"
          to: "users"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      my_scope_key: { Args: Record<PropertyKey, never>; Returns: string }
      my_shift_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          business_id: string
          on_shift: boolean
        }[]
      }
      no_independent_reason: { Args: { p_order: string }; Returns: string }
      notification_app: {
        Args: { p_data: Json; p_user: string }
        Returns: string
      }
      notify_admins: {
        Args: { p_body: string; p_title: string; p_type: string }
        Returns: undefined
      }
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
      order_card_paid: {
        Args: {
          p_amount: number
          p_fee: number
          p_order: string
          p_payment_id: string
        }
        Returns: string
      }
      order_reminder_lead: { Args: Record<PropertyKey, never>; Returns: string }
      order_route_text: { Args: { p_order: string }; Returns: string }
      pick_auto_driver: { Args: { p_business_id: string }; Returns: string }
      platform_setting: { Args: { p_key: string }; Returns: number }
      private_media_kind: { Args: { p_name: string }; Returns: string }
      promo_targets: {
        Args: { p_audience: string; p_filter: string; p_value: number }
        Returns: {
          business_id: string
          driver_id: string
        }[]
      }
      purge_order_attachments: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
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
        Args: { p_app?: string; p_platform: string; p_token: string }
        Returns: undefined
      }
      remind_expiring_orders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      report_cash_problem: {
        Args: { p_kind: string; p_note?: string; p_order_id: string }
        Returns: undefined
      }
      report_unpriced_zone: {
        Args: { p_business: string; p_address_id: string }
        Returns: boolean
      }
      request_admin_access: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      request_card_refunds: {
        Args: Record<PropertyKey, never>
        Returns: undefined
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
      service_fee: { Args: { p_business: string }; Returns: number }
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
      max_businesses: { Args: { p_owner: string }; Returns: number }
      set_business_active: {
        Args: { p_active: boolean; p_business_id: string }
        Returns: undefined
      }
      set_default_address: { Args: { p_id: string }; Returns: undefined }
      set_product_sold_out: {
        Args: { p_product_id: string; p_sold_out: boolean }
        Returns: undefined
      }
      set_push_tone: {
        Args: { p_token: string; p_tone: string }
        Returns: undefined
      }
      stamp_stats: { Args: { p_business: string }; Returns: Json }
      submit_payment_receipt: {
        Args: { p_amount: number; p_business?: string; p_image_path: string }
        Returns: string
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
      valid_price_tiers: { Args: { p: Json }; Returns: boolean }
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
