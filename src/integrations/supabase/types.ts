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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ai_messages: {
        Row: {
          action: Json | null
          content: string
          created_at: string
          id: string
          role: string
          user_id: string
        }
        Insert: {
          action?: Json | null
          content: string
          created_at?: string
          id?: string
          role: string
          user_id: string
        }
        Update: {
          action?: Json | null
          content?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      booking_schedule_settings: {
        Row: {
          allowed_days: number[]
          blocked_hours: number[]
          created_at: string
          end_hour: number
          id: string
          start_hour: number
          updated_at: string
          user_id: string
        }
        Insert: {
          allowed_days?: number[]
          blocked_hours?: number[]
          created_at?: string
          end_hour?: number
          id?: string
          start_hour?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed_days?: number[]
          blocked_hours?: number[]
          created_at?: string
          end_hour?: number
          id?: string
          start_hour?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      budget_items: {
        Row: {
          additional_value: number
          budget_id: string
          catalog_item_id: string | null
          category: string
          created_at: string
          final_value: number
          id: string
          line_total: number
          name: string
          percentage_applied: number
          quantity: number
          sort_order: number
          supplier: string
          unit_label: string
          unit_price: number
          updated_at: string
          user_id: string
        }
        Insert: {
          additional_value?: number
          budget_id: string
          catalog_item_id?: string | null
          category?: string
          created_at?: string
          final_value?: number
          id?: string
          line_total?: number
          name: string
          percentage_applied?: number
          quantity?: number
          sort_order?: number
          supplier?: string
          unit_label?: string
          unit_price?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          additional_value?: number
          budget_id?: string
          catalog_item_id?: string | null
          category?: string
          created_at?: string
          final_value?: number
          id?: string
          line_total?: number
          name?: string
          percentage_applied?: number
          quantity?: number
          sort_order?: number
          supplier?: string
          unit_label?: string
          unit_price?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_items_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_items_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "budget_items_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_items_catalog: {
        Row: {
          category: string
          created_at: string
          default_percentage: number
          default_unit_price: number
          id: string
          is_active: boolean
          name: string
          supplier: string
          unit_label: string
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          default_percentage?: number
          default_unit_price?: number
          id?: string
          is_active?: boolean
          name: string
          supplier?: string
          unit_label?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          default_percentage?: number
          default_unit_price?: number
          id?: string
          is_active?: boolean
          name?: string
          supplier?: string
          unit_label?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      budget_logs: {
        Row: {
          action: string
          budget_id: string
          created_at: string
          id: string
          new_status: string | null
          notes: string
          old_status: string | null
          user_id: string
        }
        Insert: {
          action: string
          budget_id: string
          created_at?: string
          id?: string
          new_status?: string | null
          notes?: string
          old_status?: string | null
          user_id: string
        }
        Update: {
          action?: string
          budget_id?: string
          created_at?: string
          id?: string
          new_status?: string | null
          notes?: string
          old_status?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_logs_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      budgets: {
        Row: {
          additional_total: number
          client_id: string | null
          client_name: string
          client_phone: string
          contract_id: string | null
          created_at: string
          deposit_value: number
          event_date: string | null
          event_type: string
          final_total: number
          global_percentage: number
          guest_count: number
          id: string
          notes: string
          pdf_url: string | null
          public_token: string
          status: string
          subtotal: number
          updated_at: string
          user_id: string
        }
        Insert: {
          additional_total?: number
          client_id?: string | null
          client_name: string
          client_phone?: string
          contract_id?: string | null
          created_at?: string
          deposit_value?: number
          event_date?: string | null
          event_type?: string
          final_total?: number
          global_percentage?: number
          guest_count?: number
          id?: string
          notes?: string
          pdf_url?: string | null
          public_token?: string
          status?: string
          subtotal?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          additional_total?: number
          client_id?: string | null
          client_name?: string
          client_phone?: string
          contract_id?: string | null
          created_at?: string
          deposit_value?: number
          event_date?: string | null
          event_type?: string
          final_total?: number
          global_percentage?: number
          guest_count?: number
          id?: string
          notes?: string
          pdf_url?: string | null
          public_token?: string
          status?: string
          subtotal?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budgets_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_balance_adjustments: {
        Row: {
          adjustment_date: string
          balance: number
          created_at: string
          id: string
          notes: string
          user_id: string
        }
        Insert: {
          adjustment_date?: string
          balance?: number
          created_at?: string
          id?: string
          notes?: string
          user_id: string
        }
        Update: {
          adjustment_date?: string
          balance?: number
          created_at?: string
          id?: string
          notes?: string
          user_id?: string
        }
        Relationships: []
      }
      clients: {
        Row: {
          address: string
          address_city: string
          address_complement: string
          address_neighborhood: string
          address_number: string
          address_state: string
          address_street: string
          address_zip: string
          cpf: string
          created_at: string
          email: string
          fbclid: string
          id: string
          meta_ad_id: string
          meta_adset_id: string
          meta_campaign_id: string
          name: string
          notes: string
          phone: string
          user_id: string
          utm_campaign: string
          utm_content: string
          utm_medium: string
          utm_source: string
          utm_term: string
        }
        Insert: {
          address?: string
          address_city?: string
          address_complement?: string
          address_neighborhood?: string
          address_number?: string
          address_state?: string
          address_street?: string
          address_zip?: string
          cpf?: string
          created_at?: string
          email?: string
          fbclid?: string
          id?: string
          meta_ad_id?: string
          meta_adset_id?: string
          meta_campaign_id?: string
          name: string
          notes?: string
          phone?: string
          user_id: string
          utm_campaign?: string
          utm_content?: string
          utm_medium?: string
          utm_source?: string
          utm_term?: string
        }
        Update: {
          address?: string
          address_city?: string
          address_complement?: string
          address_neighborhood?: string
          address_number?: string
          address_state?: string
          address_street?: string
          address_zip?: string
          cpf?: string
          created_at?: string
          email?: string
          fbclid?: string
          id?: string
          meta_ad_id?: string
          meta_adset_id?: string
          meta_campaign_id?: string
          name?: string
          notes?: string
          phone?: string
          user_id?: string
          utm_campaign?: string
          utm_content?: string
          utm_medium?: string
          utm_source?: string
          utm_term?: string
        }
        Relationships: []
      }
      company_settings: {
        Row: {
          address: string
          auto_confirm_payment: boolean
          auto_receipt: boolean
          cnpj: string
          company_name: string
          created_at: string
          default_bank: string
          default_entry_category: string
          default_expense_category: string
          default_pix_key: string
          email: string
          id: string
          phone: string
          updated_at: string
          user_id: string
        }
        Insert: {
          address?: string
          auto_confirm_payment?: boolean
          auto_receipt?: boolean
          cnpj?: string
          company_name?: string
          created_at?: string
          default_bank?: string
          default_entry_category?: string
          default_expense_category?: string
          default_pix_key?: string
          email?: string
          id?: string
          phone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string
          auto_confirm_payment?: boolean
          auto_receipt?: boolean
          cnpj?: string
          company_name?: string
          created_at?: string
          default_bank?: string
          default_entry_category?: string
          default_expense_category?: string
          default_pix_key?: string
          email?: string
          id?: string
          phone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      contract_intake_logs: {
        Row: {
          created_at: string
          event: string
          id: string
          new_data: Json | null
          old_data: Json | null
          source: string
          submission_id: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          event: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          source?: string
          submission_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          source?: string
          submission_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_intake_logs_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "contract_intake_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_intake_submissions: {
        Row: {
          address: string | null
          address_city: string | null
          address_complement: string | null
          address_neighborhood: string | null
          address_number: string | null
          address_state: string | null
          address_street: string | null
          birth_date: string | null
          cep: string | null
          client_id: string | null
          contract_id: string | null
          contract_notes: string | null
          cpf: string | null
          created_at: string
          deposit_value: number | null
          doc_validation: Json | null
          edit_locked: boolean
          edit_token: string | null
          edit_token_expires_at: string | null
          email: string | null
          error: string | null
          event_date: string | null
          event_notes: string | null
          event_time: string | null
          event_type: string | null
          guest_count: number | null
          id: string
          lead_id: string | null
          lead_origin: string | null
          name: string | null
          normalized_phone: string | null
          payload: Json | null
          phone: string | null
          protocol: string
          rg: string | null
          status: string
          total_value: number | null
          updated_at: string
          user_id: string | null
          uses_bbq: boolean | null
          uses_gas: boolean | null
          uses_pool: boolean | null
          visit_id: string | null
        }
        Insert: {
          address?: string | null
          address_city?: string | null
          address_complement?: string | null
          address_neighborhood?: string | null
          address_number?: string | null
          address_state?: string | null
          address_street?: string | null
          birth_date?: string | null
          cep?: string | null
          client_id?: string | null
          contract_id?: string | null
          contract_notes?: string | null
          cpf?: string | null
          created_at?: string
          deposit_value?: number | null
          doc_validation?: Json | null
          edit_locked?: boolean
          edit_token?: string | null
          edit_token_expires_at?: string | null
          email?: string | null
          error?: string | null
          event_date?: string | null
          event_notes?: string | null
          event_time?: string | null
          event_type?: string | null
          guest_count?: number | null
          id?: string
          lead_id?: string | null
          lead_origin?: string | null
          name?: string | null
          normalized_phone?: string | null
          payload?: Json | null
          phone?: string | null
          protocol: string
          rg?: string | null
          status?: string
          total_value?: number | null
          updated_at?: string
          user_id?: string | null
          uses_bbq?: boolean | null
          uses_gas?: boolean | null
          uses_pool?: boolean | null
          visit_id?: string | null
        }
        Update: {
          address?: string | null
          address_city?: string | null
          address_complement?: string | null
          address_neighborhood?: string | null
          address_number?: string | null
          address_state?: string | null
          address_street?: string | null
          birth_date?: string | null
          cep?: string | null
          client_id?: string | null
          contract_id?: string | null
          contract_notes?: string | null
          cpf?: string | null
          created_at?: string
          deposit_value?: number | null
          doc_validation?: Json | null
          edit_locked?: boolean
          edit_token?: string | null
          edit_token_expires_at?: string | null
          email?: string | null
          error?: string | null
          event_date?: string | null
          event_notes?: string | null
          event_time?: string | null
          event_type?: string | null
          guest_count?: number | null
          id?: string
          lead_id?: string | null
          lead_origin?: string | null
          name?: string | null
          normalized_phone?: string | null
          payload?: Json | null
          phone?: string | null
          protocol?: string
          rg?: string | null
          status?: string
          total_value?: number | null
          updated_at?: string
          user_id?: string | null
          uses_bbq?: boolean | null
          uses_gas?: boolean | null
          uses_pool?: boolean | null
          visit_id?: string | null
        }
        Relationships: []
      }
      contract_signatures: {
        Row: {
          budget_id: string | null
          client_address: string | null
          client_cpf: string | null
          client_name: string
          client_phone: string | null
          contract_id: string | null
          created_at: string
          deposit_percent: number
          event_date: string
          event_date_end: string | null
          event_type: string
          id: string
          payment_choice: string
          payment_due_date: string | null
          payment_method_selected: string
          rental_type: string | null
          sent_at: string | null
          sent_to_phone: string | null
          signed_at: string | null
          signed_ip: string | null
          slug: string | null
          status: string
          token: string
          total_value: number
          user_id: string
        }
        Insert: {
          budget_id?: string | null
          client_address?: string | null
          client_cpf?: string | null
          client_name: string
          client_phone?: string | null
          contract_id?: string | null
          created_at?: string
          deposit_percent?: number
          event_date: string
          event_date_end?: string | null
          event_type: string
          id?: string
          payment_choice?: string
          payment_due_date?: string | null
          payment_method_selected?: string
          rental_type?: string | null
          sent_at?: string | null
          sent_to_phone?: string | null
          signed_at?: string | null
          signed_ip?: string | null
          slug?: string | null
          status?: string
          token?: string
          total_value?: number
          user_id: string
        }
        Update: {
          budget_id?: string | null
          client_address?: string | null
          client_cpf?: string | null
          client_name?: string
          client_phone?: string | null
          contract_id?: string | null
          created_at?: string
          deposit_percent?: number
          event_date?: string
          event_date_end?: string | null
          event_type?: string
          id?: string
          payment_choice?: string
          payment_due_date?: string | null
          payment_method_selected?: string
          rental_type?: string | null
          sent_at?: string | null
          sent_to_phone?: string | null
          signed_at?: string | null
          signed_ip?: string | null
          slug?: string | null
          status?: string
          token?: string
          total_value?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_signatures_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_signatures_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_templates: {
        Row: {
          created_at: string
          id: string
          kind: string
          placeholders: Json
          source_pdf_name: string | null
          source_pdf_url: string | null
          template_text: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          placeholders?: Json
          source_pdf_name?: string | null
          source_pdf_url?: string | null
          template_text?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          placeholders?: Json
          source_pdf_name?: string | null
          source_pdf_url?: string | null
          template_text?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      contracts: {
        Row: {
          cancelled_at: string | null
          cancelled_by: string | null
          client_id: string
          created_at: string
          deposit_percent: number
          deposit_value: number
          event_date: string
          event_date_end: string | null
          event_reminder_24h_sent_at: string | null
          event_status: string
          event_time: string
          event_type: string
          extra_hours: number
          extra_hours_position: string | null
          fbclid: string
          google_event_id: string | null
          guest_count: number
          id: string
          is_day_use: boolean
          meta_ad_id: string
          meta_adset_id: string
          meta_campaign_id: string
          mp_external_reference: string
          mp_payment_id: string
          mp_payment_status: string
          mp_preference_id: string
          payment_choice: string
          payment_due_date: string | null
          payment_followup_required: boolean
          payment_method_selected: string
          payment_status: string
          remaining_value: number
          rental_type: string
          reserved_until: string | null
          source: string
          status: string
          total_value: number
          updated_at: string
          user_id: string
          utm_campaign: string
          utm_content: string
          utm_medium: string
          utm_source: string
          utm_term: string
          visit_id: string | null
        }
        Insert: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id: string
          created_at?: string
          deposit_percent?: number
          deposit_value?: number
          event_date: string
          event_date_end?: string | null
          event_reminder_24h_sent_at?: string | null
          event_status?: string
          event_time?: string
          event_type: string
          extra_hours?: number
          extra_hours_position?: string | null
          fbclid?: string
          google_event_id?: string | null
          guest_count?: number
          id?: string
          is_day_use?: boolean
          meta_ad_id?: string
          meta_adset_id?: string
          meta_campaign_id?: string
          mp_external_reference?: string
          mp_payment_id?: string
          mp_payment_status?: string
          mp_preference_id?: string
          payment_choice?: string
          payment_due_date?: string | null
          payment_followup_required?: boolean
          payment_method_selected?: string
          payment_status?: string
          remaining_value?: number
          rental_type?: string
          reserved_until?: string | null
          source?: string
          status?: string
          total_value?: number
          updated_at?: string
          user_id: string
          utm_campaign?: string
          utm_content?: string
          utm_medium?: string
          utm_source?: string
          utm_term?: string
          visit_id?: string | null
        }
        Update: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id?: string
          created_at?: string
          deposit_percent?: number
          deposit_value?: number
          event_date?: string
          event_date_end?: string | null
          event_reminder_24h_sent_at?: string | null
          event_status?: string
          event_time?: string
          event_type?: string
          extra_hours?: number
          extra_hours_position?: string | null
          fbclid?: string
          google_event_id?: string | null
          guest_count?: number
          id?: string
          is_day_use?: boolean
          meta_ad_id?: string
          meta_adset_id?: string
          meta_campaign_id?: string
          mp_external_reference?: string
          mp_payment_id?: string
          mp_payment_status?: string
          mp_preference_id?: string
          payment_choice?: string
          payment_due_date?: string | null
          payment_followup_required?: boolean
          payment_method_selected?: string
          payment_status?: string
          remaining_value?: number
          rental_type?: string
          reserved_until?: string | null
          source?: string
          status?: string
          total_value?: number
          updated_at?: string
          user_id?: string
          utm_campaign?: string
          utm_content?: string
          utm_medium?: string
          utm_source?: string
          utm_term?: string
          visit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contracts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_whatsapp_contacts: {
        Row: {
          contact_count: number
          contact_date: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          contact_count?: number
          contact_date: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          contact_count?: number
          contact_date?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      dashboard_snapshots: {
        Row: {
          active_contracts: number
          awaiting_payment: number
          confirmed: number
          future_events: number
          id: string
          month: string
          updated_at: string
          user_id: string
        }
        Insert: {
          active_contracts?: number
          awaiting_payment?: number
          confirmed?: number
          future_events?: number
          id?: string
          month: string
          updated_at?: string
          user_id: string
        }
        Update: {
          active_contracts?: number
          awaiting_payment?: number
          confirmed?: number
          future_events?: number
          id?: string
          month?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      day_use_settings: {
        Row: {
          allowed_weekdays: number[]
          contract_template: string
          created_at: string
          id: string
          included_items: string
          max_guests: number
          price: number
          time_slots: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          allowed_weekdays?: number[]
          contract_template?: string
          created_at?: string
          id?: string
          included_items?: string
          max_guests?: number
          price?: number
          time_slots?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed_weekdays?: number[]
          contract_template?: string
          created_at?: string
          id?: string
          included_items?: string
          max_guests?: number
          price?: number
          time_slots?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      documents: {
        Row: {
          contract_id: string
          created_at: string
          file_name: string
          id: string
          name: string
          type: string
          user_id: string
        }
        Insert: {
          contract_id: string
          created_at?: string
          file_name?: string
          id?: string
          name: string
          type?: string
          user_id: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          file_name?: string
          id?: string
          name?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_payments: {
        Row: {
          amount: number
          created_at: string
          date: string
          description: string
          employee_id: string
          id: string
          user_id: string
        }
        Insert: {
          amount?: number
          created_at?: string
          date: string
          description?: string
          employee_id: string
          id?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          description?: string
          employee_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_payments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          payment_type: string
          payment_value: number
          phone: string
          roles: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          payment_type?: string
          payment_value?: number
          phone?: string
          roles?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          payment_type?: string
          payment_value?: number
          phone?: string
          roles?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      event_checkouts: {
        Row: {
          checklist_clean: boolean
          checklist_equipment: boolean
          checklist_no_damage: boolean
          checklist_trash: boolean
          checkout_time: string
          client_name: string
          client_signature: string | null
          contract_id: string
          created_at: string
          delay_minutes: number
          event_date: string
          event_time_contracted: string
          fine_amount: number
          fine_status: string
          id: string
          observations: string
          staff_signature: string | null
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          checklist_clean?: boolean
          checklist_equipment?: boolean
          checklist_no_damage?: boolean
          checklist_trash?: boolean
          checkout_time?: string
          client_name: string
          client_signature?: string | null
          contract_id: string
          created_at?: string
          delay_minutes?: number
          event_date: string
          event_time_contracted?: string
          fine_amount?: number
          fine_status?: string
          id?: string
          observations?: string
          staff_signature?: string | null
          token?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          checklist_clean?: boolean
          checklist_equipment?: boolean
          checklist_no_damage?: boolean
          checklist_trash?: boolean
          checkout_time?: string
          client_name?: string
          client_signature?: string | null
          contract_id?: string
          created_at?: string
          delay_minutes?: number
          event_date?: string
          event_time_contracted?: string
          fine_amount?: number
          fine_status?: string
          id?: string
          observations?: string
          staff_signature?: string | null
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          date: string
          description: string
          due_date: string | null
          employee_id: string | null
          id: string
          installment_number: number | null
          is_fixed: boolean
          paid: boolean
          paid_date: string | null
          parent_expense_id: string | null
          payment_method: string
          subcategory: string
          total_installments: number | null
          user_id: string
        }
        Insert: {
          amount?: number
          category?: string
          created_at?: string
          date: string
          description: string
          due_date?: string | null
          employee_id?: string | null
          id?: string
          installment_number?: number | null
          is_fixed?: boolean
          paid?: boolean
          paid_date?: string | null
          parent_expense_id?: string | null
          payment_method?: string
          subcategory?: string
          total_installments?: number | null
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          date?: string
          description?: string
          due_date?: string | null
          employee_id?: string | null
          id?: string
          installment_number?: number | null
          is_fixed?: boolean
          paid?: boolean
          paid_date?: string | null
          parent_expense_id?: string | null
          payment_method?: string
          subcategory?: string
          total_installments?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_parent_expense_id_fkey"
            columns: ["parent_expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      google_settings: {
        Row: {
          access_token: string | null
          calendar_id: string | null
          calendar_name: string | null
          connected_at: string | null
          connected_email: string | null
          created_at: string
          id: string
          is_connected: boolean
          refresh_token: string | null
          token_expires_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          access_token?: string | null
          calendar_id?: string | null
          calendar_name?: string | null
          connected_at?: string | null
          connected_email?: string | null
          created_at?: string
          id?: string
          is_connected?: boolean
          refresh_token?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string | null
          calendar_id?: string | null
          calendar_name?: string | null
          connected_at?: string | null
          connected_email?: string | null
          created_at?: string
          id?: string
          is_connected?: boolean
          refresh_token?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      google_sync_logs: {
        Row: {
          action: string
          contract_id: string | null
          created_at: string
          google_event_id: string | null
          id: string
          message: string | null
          status: string
          user_id: string
        }
        Insert: {
          action: string
          contract_id?: string | null
          created_at?: string
          google_event_id?: string | null
          id?: string
          message?: string | null
          status?: string
          user_id: string
        }
        Update: {
          action?: string
          contract_id?: string | null
          created_at?: string
          google_event_id?: string | null
          id?: string
          message?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      key_delivery_terms: {
        Row: {
          client_cpf: string
          client_name: string
          contract_id: string
          created_at: string
          delivery_datetime: string
          event_date: string
          event_time: string
          event_type: string
          id: string
          pdf_url: string | null
          rubric_image: string | null
          signature_image: string | null
          signed_at: string | null
          signed_ip: string | null
          status: string
          token: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          client_cpf?: string
          client_name: string
          contract_id: string
          created_at?: string
          delivery_datetime?: string
          event_date: string
          event_time?: string
          event_type?: string
          id?: string
          pdf_url?: string | null
          rubric_image?: string | null
          signature_image?: string | null
          signed_at?: string | null
          signed_ip?: string | null
          status?: string
          token?: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          client_cpf?: string
          client_name?: string
          contract_id?: string
          created_at?: string
          delivery_datetime?: string
          event_date?: string
          event_time?: string
          event_type?: string
          id?: string
          pdf_url?: string | null
          rubric_image?: string | null
          signature_image?: string | null
          signed_at?: string | null
          signed_ip?: string | null
          status?: string
          token?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      lead_status_history: {
        Row: {
          changed_at: string
          from_stage: string | null
          id: string
          lead_id: string
          to_stage: string
          user_id: string
        }
        Insert: {
          changed_at?: string
          from_stage?: string | null
          id?: string
          lead_id: string
          to_stage: string
          user_id: string
        }
        Update: {
          changed_at?: string
          from_stage?: string | null
          id?: string
          lead_id?: string
          to_stage?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_status_history_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          contract_id: string | null
          created_at: string
          human_mode: boolean
          id: string
          interest_date: string | null
          last_interaction: string | null
          name: string
          notes: string | null
          origin: string
          phone: string
          stage: string
          tags: string[] | null
          updated_at: string
          user_id: string
          visit_id: string | null
        }
        Insert: {
          contract_id?: string | null
          created_at?: string
          human_mode?: boolean
          id?: string
          interest_date?: string | null
          last_interaction?: string | null
          name: string
          notes?: string | null
          origin?: string
          phone?: string
          stage?: string
          tags?: string[] | null
          updated_at?: string
          user_id: string
          visit_id?: string | null
        }
        Update: {
          contract_id?: string | null
          created_at?: string
          human_mode?: boolean
          id?: string
          interest_date?: string | null
          last_interaction?: string | null
          name?: string
          notes?: string | null
          origin?: string
          phone?: string
          stage?: string
          tags?: string[] | null
          updated_at?: string
          user_id?: string
          visit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id"]
          },
        ]
      }
      leadzy_automation_events: {
        Row: {
          contact_key: string
          contact_name: string | null
          created_at: string
          event_type: string
          id: string
          message_text: string | null
          metadata: Json
          script_id: string | null
          script_name: string | null
          trigger_id: string | null
          trigger_name: string | null
        }
        Insert: {
          contact_key: string
          contact_name?: string | null
          created_at?: string
          event_type: string
          id?: string
          message_text?: string | null
          metadata?: Json
          script_id?: string | null
          script_name?: string | null
          trigger_id?: string | null
          trigger_name?: string | null
        }
        Update: {
          contact_key?: string
          contact_name?: string | null
          created_at?: string
          event_type?: string
          id?: string
          message_text?: string | null
          metadata?: Json
          script_id?: string | null
          script_name?: string | null
          trigger_id?: string | null
          trigger_name?: string | null
        }
        Relationships: []
      }
      leadzy_panel_state: {
        Row: {
          id: string
          payload: Json
          updated_at: string
        }
        Insert: {
          id: string
          payload?: Json
          updated_at?: string
        }
        Update: {
          id?: string
          payload?: Json
          updated_at?: string
        }
        Relationships: []
      }
      manual_entries: {
        Row: {
          amount: number
          category: string
          created_at: string
          date: string
          description: string
          id: string
          notes: string
          payment_method: string
          user_id: string
        }
        Insert: {
          amount?: number
          category?: string
          created_at?: string
          date: string
          description: string
          id?: string
          notes?: string
          payment_method?: string
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          date?: string
          description?: string
          id?: string
          notes?: string
          payment_method?: string
          user_id?: string
        }
        Relationships: []
      }
      mercado_pago_settings: {
        Row: {
          access_token: string
          client_id: string
          client_secret: string
          created_at: string
          failure_url: string
          id: string
          is_active: boolean
          pending_url: string
          public_key: string
          success_url: string
          updated_at: string
          user_id: string
          webhook_secret: string
          webhook_url: string
        }
        Insert: {
          access_token?: string
          client_id?: string
          client_secret?: string
          created_at?: string
          failure_url?: string
          id?: string
          is_active?: boolean
          pending_url?: string
          public_key?: string
          success_url?: string
          updated_at?: string
          user_id: string
          webhook_secret?: string
          webhook_url?: string
        }
        Update: {
          access_token?: string
          client_id?: string
          client_secret?: string
          created_at?: string
          failure_url?: string
          id?: string
          is_active?: boolean
          pending_url?: string
          public_key?: string
          success_url?: string
          updated_at?: string
          user_id?: string
          webhook_secret?: string
          webhook_url?: string
        }
        Relationships: []
      }
      meta_event_logs: {
        Row: {
          created_at: string
          error_message: string | null
          event_id: string
          event_name: string
          id: string
          payload: Json | null
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          event_id?: string
          event_name?: string
          id?: string
          payload?: Json | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          event_id?: string
          event_name?: string
          id?: string
          payload?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      meta_pixel_settings: {
        Row: {
          access_token: string
          capi_enabled: boolean
          conversion_event: string
          created_at: string
          id: string
          pixel_enabled: boolean
          pixel_id: string
          send_value: boolean
          updated_at: string
          user_id: string
          value_source: string
          whatsapp_number: string
        }
        Insert: {
          access_token?: string
          capi_enabled?: boolean
          conversion_event?: string
          created_at?: string
          id?: string
          pixel_enabled?: boolean
          pixel_id?: string
          send_value?: boolean
          updated_at?: string
          user_id: string
          value_source?: string
          whatsapp_number?: string
        }
        Update: {
          access_token?: string
          capi_enabled?: boolean
          conversion_event?: string
          created_at?: string
          id?: string
          pixel_enabled?: boolean
          pixel_id?: string
          send_value?: boolean
          updated_at?: string
          user_id?: string
          value_source?: string
          whatsapp_number?: string
        }
        Relationships: []
      }
      mp_payment_logs: {
        Row: {
          amount: number
          contract_id: string
          created_at: string
          id: string
          mp_payment_id: string
          raw_payload: Json | null
          status: string
          user_id: string
        }
        Insert: {
          amount?: number
          contract_id: string
          created_at?: string
          id?: string
          mp_payment_id?: string
          raw_payload?: Json | null
          status?: string
          user_id: string
        }
        Update: {
          amount?: number
          contract_id?: string
          created_at?: string
          id?: string
          mp_payment_id?: string
          raw_payload?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          contract_id: string
          created_at: string
          date: string
          description: string
          id: string
          user_id: string
        }
        Insert: {
          amount?: number
          contract_id: string
          created_at?: string
          date: string
          description?: string
          id?: string
          user_id: string
        }
        Update: {
          amount?: number
          contract_id?: string
          created_at?: string
          date?: string
          description?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_stages: {
        Row: {
          color: string
          created_at: string
          default_template_key: string | null
          id: string
          is_active: boolean
          is_system: boolean
          label: string
          sort_order: number
          stage_key: string
          updated_at: string
          user_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          default_template_key?: string | null
          id?: string
          is_active?: boolean
          is_system?: boolean
          label: string
          sort_order?: number
          stage_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          default_template_key?: string | null
          id?: string
          is_active?: boolean
          is_system?: boolean
          label?: string
          sort_order?: number
          stage_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pix_settings: {
        Row: {
          bank: string
          beneficiary_name: string
          created_at: string
          id: string
          pix_key: string
          updated_at: string
          user_id: string
        }
        Insert: {
          bank?: string
          beneficiary_name?: string
          created_at?: string
          id?: string
          pix_key?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          bank?: string
          beneficiary_name?: string
          created_at?: string
          id?: string
          pix_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      portfolio_faqs: {
        Row: {
          answer: string
          created_at: string
          id: string
          question: string
          sort_order: number
          user_id: string
          visible: boolean
        }
        Insert: {
          answer: string
          created_at?: string
          id?: string
          question: string
          sort_order?: number
          user_id: string
          visible?: boolean
        }
        Update: {
          answer?: string
          created_at?: string
          id?: string
          question?: string
          sort_order?: number
          user_id?: string
          visible?: boolean
        }
        Relationships: []
      }
      portfolio_instagram_posts: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          post_type: string | null
          sort_order: number
          thumb_url: string | null
          url: string
          user_id: string
          visible: boolean
        }
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          post_type?: string | null
          sort_order?: number
          thumb_url?: string | null
          url: string
          user_id: string
          visible?: boolean
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          post_type?: string | null
          sort_order?: number
          thumb_url?: string | null
          url?: string
          user_id?: string
          visible?: boolean
        }
        Relationships: []
      }
      portfolio_media: {
        Row: {
          ai_suggested_category: string | null
          category: string
          created_at: string
          description: string | null
          featured: boolean
          file_path: string
          id: string
          is_360: boolean
          media_type: string
          sort_order: number
          thumb_path: string | null
          title: string | null
          updated_at: string
          user_id: string
          visible: boolean
        }
        Insert: {
          ai_suggested_category?: string | null
          category?: string
          created_at?: string
          description?: string | null
          featured?: boolean
          file_path: string
          id?: string
          is_360?: boolean
          media_type?: string
          sort_order?: number
          thumb_path?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
          visible?: boolean
        }
        Update: {
          ai_suggested_category?: string | null
          category?: string
          created_at?: string
          description?: string | null
          featured?: boolean
          file_path?: string
          id?: string
          is_360?: boolean
          media_type?: string
          sort_order?: number
          thumb_path?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
          visible?: boolean
        }
        Relationships: []
      }
      portfolio_settings: {
        Row: {
          address: string | null
          created_at: string
          diferenciais: Json | null
          estrutura: Json | null
          headline: string | null
          hero_path: string | null
          hero_type: string | null
          id: string
          instagram_avatar_path: string | null
          instagram_following: number | null
          instagram_handle: string | null
          instagram_url: string | null
          maps_url: string | null
          show_instagram: boolean | null
          subheadline: string | null
          updated_at: string
          user_id: string
          values_text: string | null
          whatsapp: string | null
        }
        Insert: {
          address?: string | null
          created_at?: string
          diferenciais?: Json | null
          estrutura?: Json | null
          headline?: string | null
          hero_path?: string | null
          hero_type?: string | null
          id?: string
          instagram_avatar_path?: string | null
          instagram_following?: number | null
          instagram_handle?: string | null
          instagram_url?: string | null
          maps_url?: string | null
          show_instagram?: boolean | null
          subheadline?: string | null
          updated_at?: string
          user_id: string
          values_text?: string | null
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          diferenciais?: Json | null
          estrutura?: Json | null
          headline?: string | null
          hero_path?: string | null
          hero_type?: string | null
          id?: string
          instagram_avatar_path?: string | null
          instagram_following?: number | null
          instagram_handle?: string | null
          instagram_url?: string | null
          maps_url?: string | null
          show_instagram?: boolean | null
          subheadline?: string | null
          updated_at?: string
          user_id?: string
          values_text?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      portfolio_testimonials: {
        Row: {
          author: string
          created_at: string
          id: string
          rating: number | null
          sort_order: number
          text: string
          user_id: string
          visible: boolean
        }
        Insert: {
          author: string
          created_at?: string
          id?: string
          rating?: number | null
          sort_order?: number
          text: string
          user_id: string
          visible?: boolean
        }
        Update: {
          author?: string
          created_at?: string
          id?: string
          rating?: number | null
          sort_order?: number
          text?: string
          user_id?: string
          visible?: boolean
        }
        Relationships: []
      }
      push_config: {
        Row: {
          created_at: string | null
          id: string
          vapid_private_key_jwk: string
          vapid_public_key: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          vapid_private_key_jwk: string
          vapid_public_key: string
        }
        Update: {
          created_at?: string | null
          id?: string
          vapid_private_key_jwk?: string
          vapid_public_key?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string | null
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string | null
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string | null
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      recurring_expense_runs: {
        Row: {
          created_at: string
          expense_id: string | null
          id: string
          month: string
          recurring_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expense_id?: string | null
          id?: string
          month: string
          recurring_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          expense_id?: string | null
          id?: string
          month?: string
          recurring_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_expense_runs_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: false
            referencedRelation: "recurring_expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_expenses: {
        Row: {
          active: boolean
          amount: number
          category: string
          created_at: string
          description: string
          due_day: number
          first_expense_id: string | null
          id: string
          last_paid_month: string | null
          paid_installments: number
          payment_method: string
          total_installments: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          active?: boolean
          amount?: number
          category?: string
          created_at?: string
          description: string
          due_day?: number
          first_expense_id?: string | null
          id?: string
          last_paid_month?: string | null
          paid_installments?: number
          payment_method?: string
          total_installments?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          amount?: number
          category?: string
          created_at?: string
          description?: string
          due_day?: number
          first_expense_id?: string | null
          id?: string
          last_paid_month?: string | null
          paid_installments?: number
          payment_method?: string
          total_installments?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_expenses_first_expense_id_fkey"
            columns: ["first_expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      signature_audit_logs: {
        Row: {
          browser: string | null
          client_cpf: string | null
          client_name: string
          contract_id: string
          contract_version: number
          created_at: string
          device_type: string | null
          id: string
          operating_system: string | null
          pdf_hash: string | null
          read_confirmed: boolean
          signature_type: string
          signed_at: string
          signed_file_name: string
          signer_ip: string | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          browser?: string | null
          client_cpf?: string | null
          client_name: string
          contract_id: string
          contract_version?: number
          created_at?: string
          device_type?: string | null
          id?: string
          operating_system?: string | null
          pdf_hash?: string | null
          read_confirmed?: boolean
          signature_type?: string
          signed_at: string
          signed_file_name: string
          signer_ip?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          browser?: string | null
          client_cpf?: string | null
          client_name?: string
          contract_id?: string
          contract_version?: number
          created_at?: string
          device_type?: string | null
          id?: string
          operating_system?: string | null
          pdf_hash?: string | null
          read_confirmed?: boolean
          signature_type?: string
          signed_at?: string
          signed_file_name?: string
          signer_ip?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signature_audit_logs_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_automation_rules: {
        Row: {
          auto_message_template_key: string | null
          auto_send: boolean
          created_at: string
          enabled: boolean
          followup_after_hours: number | null
          followup_template_key: string | null
          id: string
          stage_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          auto_message_template_key?: string | null
          auto_send?: boolean
          created_at?: string
          enabled?: boolean
          followup_after_hours?: number | null
          followup_template_key?: string | null
          id?: string
          stage_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_message_template_key?: string | null
          auto_send?: boolean
          created_at?: string
          enabled?: boolean
          followup_after_hours?: number | null
          followup_template_key?: string | null
          id?: string
          stage_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stage_automation_rules_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string
          category: string
          created_at: string
          email: string
          id: string
          instagram: string
          is_active: boolean
          is_favorite: boolean
          name: string
          notes: string
          phone: string
          price_range: string
          rating: number
          services: string
          updated_at: string
          user_id: string
          website: string
        }
        Insert: {
          address?: string
          category?: string
          created_at?: string
          email?: string
          id?: string
          instagram?: string
          is_active?: boolean
          is_favorite?: boolean
          name: string
          notes?: string
          phone?: string
          price_range?: string
          rating?: number
          services?: string
          updated_at?: string
          user_id: string
          website?: string
        }
        Update: {
          address?: string
          category?: string
          created_at?: string
          email?: string
          id?: string
          instagram?: string
          is_active?: boolean
          is_favorite?: boolean
          name?: string
          notes?: string
          phone?: string
          price_range?: string
          rating?: number
          services?: string
          updated_at?: string
          user_id?: string
          website?: string
        }
        Relationships: []
      }
      visits: {
        Row: {
          client_id: string | null
          client_name: string
          client_phone: string
          confirmation_slug: string | null
          confirmation_token: string | null
          confirmed_at: string | null
          created_at: string
          deposit_percent: number
          event_type_desired: string
          event_value: number
          fbclid: string
          google_event_id: string | null
          guest_count: number
          id: string
          interest_event_date: string | null
          lead_source: string
          meta_ad_id: string
          meta_adset_id: string
          meta_campaign_id: string
          notes: string | null
          reminder_24h_sent_at: string | null
          status: string
          updated_at: string
          user_id: string
          utm_campaign: string
          utm_content: string
          utm_medium: string
          utm_source: string
          utm_term: string
          visit_date: string
          visit_time: string
        }
        Insert: {
          client_id?: string | null
          client_name: string
          client_phone: string
          confirmation_slug?: string | null
          confirmation_token?: string | null
          confirmed_at?: string | null
          created_at?: string
          deposit_percent?: number
          event_type_desired?: string
          event_value?: number
          fbclid?: string
          google_event_id?: string | null
          guest_count?: number
          id?: string
          interest_event_date?: string | null
          lead_source?: string
          meta_ad_id?: string
          meta_adset_id?: string
          meta_campaign_id?: string
          notes?: string | null
          reminder_24h_sent_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
          utm_campaign?: string
          utm_content?: string
          utm_medium?: string
          utm_source?: string
          utm_term?: string
          visit_date: string
          visit_time: string
        }
        Update: {
          client_id?: string | null
          client_name?: string
          client_phone?: string
          confirmation_slug?: string | null
          confirmation_token?: string | null
          confirmed_at?: string | null
          created_at?: string
          deposit_percent?: number
          event_type_desired?: string
          event_value?: number
          fbclid?: string
          google_event_id?: string | null
          guest_count?: number
          id?: string
          interest_event_date?: string | null
          lead_source?: string
          meta_ad_id?: string
          meta_adset_id?: string
          meta_campaign_id?: string
          notes?: string | null
          reminder_24h_sent_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          utm_campaign?: string
          utm_content?: string
          utm_medium?: string
          utm_source?: string
          utm_term?: string
          visit_date?: string
          visit_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "visits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_connection: {
        Row: {
          connected_at: string | null
          connected_phone: string | null
          created_at: string
          disconnected_at: string | null
          id: string
          session_name: string
          status: string
          updated_at: string
          user_id: string
          waha_api_key: string
          waha_url: string
        }
        Insert: {
          connected_at?: string | null
          connected_phone?: string | null
          created_at?: string
          disconnected_at?: string | null
          id?: string
          session_name?: string
          status?: string
          updated_at?: string
          user_id: string
          waha_api_key?: string
          waha_url?: string
        }
        Update: {
          connected_at?: string | null
          connected_phone?: string | null
          created_at?: string
          disconnected_at?: string | null
          id?: string
          session_name?: string
          status?: string
          updated_at?: string
          user_id?: string
          waha_api_key?: string
          waha_url?: string
        }
        Relationships: []
      }
      whatsapp_logs: {
        Row: {
          created_at: string
          details: Json | null
          event_type: string
          id: string
          message: string
          user_id: string
        }
        Insert: {
          created_at?: string
          details?: Json | null
          event_type?: string
          id?: string
          message?: string
          user_id: string
        }
        Update: {
          created_at?: string
          details?: Json | null
          event_type?: string
          id?: string
          message?: string
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_messages: {
        Row: {
          body: string
          created_at: string
          direction: string
          id: string
          lead_id: string
          raw_payload: Json | null
          status: string
          timestamp: string
          user_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          direction?: string
          id?: string
          lead_id: string
          raw_payload?: Json | null
          status?: string
          timestamp?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          direction?: string
          id?: string
          lead_id?: string
          raw_payload?: Json | null
          status?: string
          timestamp?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_templates: {
        Row: {
          created_at: string
          id: string
          template_key: string
          template_text: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          template_key: string
          template_text?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          template_key?: string
          template_text?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      windsor_settings: {
        Row: {
          api_key: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          api_key?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          api_key?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_budget_by_token: {
        Args: { p_token: string }
        Returns: {
          additional_total: number
          client_name: string
          client_phone: string
          created_at: string
          deposit_value: number
          event_date: string
          event_type: string
          final_total: number
          global_percentage: number
          guest_count: number
          id: string
          notes: string
          public_token: string
          status: string
          subtotal: number
          updated_at: string
        }[]
      }
      get_budget_items_by_token: {
        Args: { p_token: string }
        Returns: {
          budget_id: string
          category: string
          final_value: number
          id: string
          name: string
          quantity: number
          sort_order: number
          unit_label: string
        }[]
      }
      notify_push: {
        Args: { p_body: string; p_tag: string; p_title: string; p_url: string }
        Returns: undefined
      }
      pay_recurring_expense: {
        Args: { p_amount: number; p_month: string; p_recurring_id: string }
        Returns: {
          amount: number
          category: string
          created_at: string
          date: string
          description: string
          due_date: string | null
          employee_id: string | null
          id: string
          installment_number: number | null
          is_fixed: boolean
          paid: boolean
          paid_date: string | null
          parent_expense_id: string | null
          payment_method: string
          subcategory: string
          total_installments: number | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "expenses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      send_due_reminders: { Args: never; Returns: undefined }
      send_visit_day_reminders: { Args: never; Returns: undefined }
      urlencode: { Args: { input: string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
