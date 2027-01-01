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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      _mig_probe: {
        Row: {
          k: string
          v: string | null
        }
        ComputedFields: never
        Insert: {
          k: string
          v?: string | null
        }
        Update: {
          k?: string
          v?: string | null
        }
        Relationships: []
      }
      _mig_stage: {
        Row: {
          applied_at: string | null
          name: string
          sql: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          name: string
          sql: string
        }
        Update: {
          applied_at?: string | null
          name?: string
          sql?: string
        }
        Relationships: []
      }
      ab_test_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          metadata: Json | null
          test_name: string
          variant: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          metadata?: Json | null
          test_name: string
          variant: string
          visitor_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          metadata?: Json | null
          test_name?: string
          variant?: string
          visitor_id?: string
        }
        Relationships: []
      }
      account_mailbox_proofs: {
        Row: {
          amr_at: string
          created_at: string
          email: string
          id: number
          method: string
          password_cleared: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amr_at: string
          created_at?: string
          email: string
          id?: never
          method: string
          password_cleared?: boolean
          user_id: string
        }
        Update: {
          amr_at?: string
          created_at?: string
          email?: string
          id?: never
          method?: string
          password_cleared?: boolean
          user_id?: string
        }
        Relationships: []
      }
      account_password_clears: {
        Row: {
          cleared_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cleared_at?: string
          session_id: string
          user_id: string
        }
        Update: {
          cleared_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_key_attempts: {
        Row: {
          address_hash: string
          failures: number
          locked_until: string | null
          window_start: string
        }
        ComputedFields: never
        Insert: {
          address_hash: string
          failures?: number
          locked_until?: string | null
          window_start?: string
        }
        Update: {
          address_hash?: string
          failures?: number
          locked_until?: string | null
          window_start?: string
        }
        Relationships: []
      }
      affiliate_account_links: {
        Row: {
          affiliate_id: string
          created_at: string
          expires_at: string
          id: string
          new_email: string | null
          purpose: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          created_at?: string
          expires_at?: string
          id?: string
          new_email?: string | null
          purpose: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          affiliate_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          new_email?: string | null
          purpose?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_account_links_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_click_days: {
        Row: {
          affiliate_id: string
          clicks: number
          day: string
          visitors: number
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          clicks: number
          day: string
          visitors: number
        }
        Update: {
          affiliate_id?: string
          clicks?: number
          day?: string
          visitors?: number
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_click_days_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_clicks: {
        Row: {
          affiliate_id: string
          created_at: string
          id: string
          ip_hash: string | null
          referrer: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          created_at?: string
          id?: string
          ip_hash?: string | null
          referrer?: string | null
          user_agent?: string | null
        }
        Update: {
          affiliate_id?: string
          created_at?: string
          id?: string
          ip_hash?: string | null
          referrer?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_clicks_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_conversions: {
        Row: {
          affiliate_id: string
          approved_at: string | null
          commission_amount: number
          created_at: string
          currency: string | null
          id: string
          paid_at: string | null
          product_name: string | null
          review_flags: string[]
          sale_amount: number
          status: string
          stripe_session_id: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          approved_at?: string | null
          commission_amount: number
          created_at?: string
          currency?: string | null
          id?: string
          paid_at?: string | null
          product_name?: string | null
          review_flags?: string[]
          sale_amount: number
          status?: string
          stripe_session_id: string
        }
        Update: {
          affiliate_id?: string
          approved_at?: string | null
          commission_amount?: number
          created_at?: string
          currency?: string | null
          id?: string
          paid_at?: string | null
          product_name?: string | null
          review_flags?: string[]
          sale_amount?: number
          status?: string
          stripe_session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_conversions_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_hash_keys: {
        Row: {
          created_at: string
          hash_key: string
          purpose: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hash_key: string
          purpose: string
        }
        Update: {
          created_at?: string
          hash_key?: string
          purpose?: string
        }
        Relationships: []
      }
      affiliate_payout_requests: {
        Row: {
          affiliate_id: string
          amount_cents: number
          conversion_ids: string[] | null
          id: string
          note: string | null
          requested_at: string
          resolved_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          amount_cents: number
          conversion_ids?: string[] | null
          id?: string
          note?: string | null
          requested_at?: string
          resolved_at?: string | null
          status?: string
        }
        Update: {
          affiliate_id?: string
          amount_cents?: number
          conversion_ids?: string[] | null
          id?: string
          note?: string | null
          requested_at?: string
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_payout_requests_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_sessions: {
        Row: {
          affiliate_id: string
          created_at: string
          expires_at: string
          id: string
          session_token: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          created_at?: string
          expires_at?: string
          id?: string
          session_token?: string | null
          token_hash: string
        }
        Update: {
          affiliate_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          session_token?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_sessions_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_sign_in_networks: {
        Row: {
          affiliate_id: string
          first_seen: string
          last_seen: string
          network_key: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          first_seen?: string
          last_seen?: string
          network_key: string
        }
        Update: {
          affiliate_id?: string
          first_seen?: string
          last_seen?: string
          network_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_sign_in_networks_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliates: {
        Row: {
          commission_amount: number
          created_at: string
          email: string
          email_confirmed_at: string | null
          id: string
          paid_out: number
          password_hash: string
          pending_payout: number
          referral_code: string
          status: string
          total_earnings: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_amount?: number
          created_at?: string
          email: string
          email_confirmed_at?: string | null
          id?: string
          paid_out?: number
          password_hash: string
          pending_payout?: number
          referral_code?: string
          status?: string
          total_earnings?: number
          updated_at?: string
        }
        Update: {
          commission_amount?: number
          created_at?: string
          email?: string
          email_confirmed_at?: string | null
          id?: string
          paid_out?: number
          password_hash?: string
          pending_payout?: number
          referral_code?: string
          status?: string
          total_earnings?: number
          updated_at?: string
        }
        Relationships: []
      }
      agent_learned_answers: {
        Row: {
          answer_kind: string
          answer_value: string
          created_at: string
          id: number
          question_key: string
          question_label: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer_kind: string
          answer_value?: string
          created_at?: string
          id?: never
          question_key: string
          question_label: string
          updated_at?: string
          user_id: string
        }
        Update: {
          answer_kind?: string
          answer_value?: string
          created_at?: string
          id?: never
          question_key?: string
          question_label?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_mandates: {
        Row: {
          active: boolean
          address: string | null
          apply_mode: string
          auto_apply_daily_cap: number
          auto_apply_sources: string[]
          auto_released_count: number
          blocked_companies: string[]
          category: string
          city: string
          consent_to_processing: boolean
          countries: string | null
          country: string
          cover_note: string | null
          created_at: string
          daily_count: number
          earliest_start: string
          email: string
          email_attempted_at: string | null
          email_last_sent_at: string | null
          email_opt_in: boolean
          employer_cooldown_days: number
          full_name: string
          hold_first_n: number
          include_uncategorised: boolean
          last_prepare_kick_at: string | null
          last_run_at: string | null
          last_run_summary: Json | null
          linkedin: string
          location: string
          max_age_days: number | null
          pause_reason: string
          paused_until: string | null
          phone: string
          postcode: string | null
          q: string
          remote_only: boolean
          requires_sponsorship: boolean | null
          resume_file_url: string
          resume_text: string
          salary_expectation: string
          salary_min: number | null
          share_demographics: boolean
          tailor_cover_note: boolean
          undo_window_seconds: number
          updated_at: string
          user_id: string
          website: string
          willing_to_relocate: boolean | null
          work_authorized: boolean | null
          work_authorized_countries: string[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          apply_mode?: string
          auto_apply_daily_cap?: number
          auto_apply_sources?: string[]
          auto_released_count?: number
          blocked_companies?: string[]
          category?: string
          city?: string
          consent_to_processing?: boolean
          countries?: string | null
          country?: string
          cover_note?: string | null
          created_at?: string
          daily_count?: number
          earliest_start?: string
          email?: string
          email_attempted_at?: string | null
          email_last_sent_at?: string | null
          email_opt_in?: boolean
          employer_cooldown_days?: number
          full_name?: string
          hold_first_n?: number
          include_uncategorised?: boolean
          last_prepare_kick_at?: string | null
          last_run_at?: string | null
          last_run_summary?: Json | null
          linkedin?: string
          location?: string
          max_age_days?: number | null
          pause_reason?: string
          paused_until?: string | null
          phone?: string
          postcode?: string | null
          q?: string
          remote_only?: boolean
          requires_sponsorship?: boolean | null
          resume_file_url?: string
          resume_text?: string
          salary_expectation?: string
          salary_min?: number | null
          share_demographics?: boolean
          tailor_cover_note?: boolean
          undo_window_seconds?: number
          updated_at?: string
          user_id: string
          website?: string
          willing_to_relocate?: boolean | null
          work_authorized?: boolean | null
          work_authorized_countries?: string[]
        }
        Update: {
          active?: boolean
          address?: string | null
          apply_mode?: string
          auto_apply_daily_cap?: number
          auto_apply_sources?: string[]
          auto_released_count?: number
          blocked_companies?: string[]
          category?: string
          city?: string
          consent_to_processing?: boolean
          countries?: string | null
          country?: string
          cover_note?: string | null
          created_at?: string
          daily_count?: number
          earliest_start?: string
          email?: string
          email_attempted_at?: string | null
          email_last_sent_at?: string | null
          email_opt_in?: boolean
          employer_cooldown_days?: number
          full_name?: string
          hold_first_n?: number
          include_uncategorised?: boolean
          last_prepare_kick_at?: string | null
          last_run_at?: string | null
          last_run_summary?: Json | null
          linkedin?: string
          location?: string
          max_age_days?: number | null
          pause_reason?: string
          paused_until?: string | null
          phone?: string
          postcode?: string | null
          q?: string
          remote_only?: boolean
          requires_sponsorship?: boolean | null
          resume_file_url?: string
          resume_text?: string
          salary_expectation?: string
          salary_min?: number | null
          share_demographics?: boolean
          tailor_cover_note?: boolean
          undo_window_seconds?: number
          updated_at?: string
          user_id?: string
          website?: string
          willing_to_relocate?: boolean | null
          work_authorized?: boolean | null
          work_authorized_countries?: string[]
        }
        Relationships: []
      }
      agent_passes: {
        Row: {
          activated_at: string | null
          activated_user_agent: string | null
          activated_via: string | null
          amount_cents: number
          applications_total: number
          applications_used: number
          close_reason: string | null
          closed_at: string | null
          created_at: string
          daily_quota: number
          expires_at: string | null
          id: string
          purchased_at: string
          rate_per_min: number
          session_hours: number
          settled_at: string | null
          shelf_expires_at: string
          stripe_payment_intent_id: string | null
          stripe_session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          activated_user_agent?: string | null
          activated_via?: string | null
          amount_cents: number
          applications_total: number
          applications_used?: number
          close_reason?: string | null
          closed_at?: string | null
          created_at?: string
          daily_quota: number
          expires_at?: string | null
          id?: string
          purchased_at?: string
          rate_per_min: number
          session_hours: number
          settled_at?: string | null
          shelf_expires_at: string
          stripe_payment_intent_id?: string | null
          stripe_session_id: string
          user_id: string
        }
        Update: {
          activated_at?: string | null
          activated_user_agent?: string | null
          activated_via?: string | null
          amount_cents?: number
          applications_total?: number
          applications_used?: number
          close_reason?: string | null
          closed_at?: string | null
          created_at?: string
          daily_quota?: number
          expires_at?: string | null
          id?: string
          purchased_at?: string
          rate_per_min?: number
          session_hours?: number
          settled_at?: string | null
          shelf_expires_at?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_pending_questions: {
        Row: {
          answer_kind: string
          company: string | null
          first_seen_at: string
          id: number
          last_seen_at: string
          options: NonNullable<Json>
          posting_id: string | null
          question_key: string
          question_label: string
          refusal_reason: string
          seen_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer_kind: string
          company?: string | null
          first_seen_at?: string
          id?: never
          last_seen_at?: string
          options?: NonNullable<Json>
          posting_id?: string | null
          question_key: string
          question_label: string
          refusal_reason?: string
          seen_count?: number
          user_id: string
        }
        Update: {
          answer_kind?: string
          company?: string | null
          first_seen_at?: string
          id?: never
          last_seen_at?: string
          options?: NonNullable<Json>
          posting_id?: string | null
          question_key?: string
          question_label?: string
          refusal_reason?: string
          seen_count?: number
          user_id?: string
        }
        Relationships: []
      }
      agent_queue: {
        Row: {
          apply_url: string
          category: string
          company: string
          company_token: string
          created_at: string
          decided_at: string | null
          fit_pct: number | null
          id: number
          location: string
          pass_id: string | null
          pass_refunded_at: string | null
          posted_at: string | null
          posting_id: string
          reasons: NonNullable<Json>
          salary: string
          search_id: number | null
          search_label: string
          status: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          apply_url?: string
          category?: string
          company?: string
          company_token?: string
          created_at?: string
          decided_at?: string | null
          fit_pct?: number | null
          id?: never
          location?: string
          pass_id?: string | null
          pass_refunded_at?: string | null
          posted_at?: string | null
          posting_id: string
          reasons?: NonNullable<Json>
          salary?: string
          search_id?: number | null
          search_label?: string
          status?: string
          title?: string
          user_id: string
        }
        Update: {
          apply_url?: string
          category?: string
          company?: string
          company_token?: string
          created_at?: string
          decided_at?: string | null
          fit_pct?: number | null
          id?: never
          location?: string
          pass_id?: string | null
          pass_refunded_at?: string | null
          posted_at?: string | null
          posting_id?: string
          reasons?: NonNullable<Json>
          salary?: string
          search_id?: number | null
          search_label?: string
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_queue_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "agent_passes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_queue_search_id_fkey"
            columns: ["search_id"]
            isOneToOne: false
            referencedRelation: "agent_searches"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_searches: {
        Row: {
          active: boolean
          category: string
          countries: string | null
          created_at: string
          daily_count: number
          id: number
          include_uncategorised: boolean
          label: string
          last_run_at: string | null
          last_run_summary: Json | null
          location: string
          max_age_days: number | null
          q: string
          remote_only: boolean
          salary_min: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string
          countries?: string | null
          created_at?: string
          daily_count?: number
          id?: never
          include_uncategorised?: boolean
          label?: string
          last_run_at?: string | null
          last_run_summary?: Json | null
          location?: string
          max_age_days?: number | null
          q?: string
          remote_only?: boolean
          salary_min?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          category?: string
          countries?: string | null
          created_at?: string
          daily_count?: number
          id?: never
          include_uncategorised?: boolean
          label?: string
          last_run_at?: string | null
          last_run_summary?: Json | null
          location?: string
          max_age_days?: number | null
          q?: string
          remote_only?: boolean
          salary_min?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_submissions: {
        Row: {
          answers: NonNullable<Json>
          apply_url: string
          attempts: number
          blockers: NonNullable<Json>
          claimable_at: string | null
          claimed_at: string | null
          claimed_by: string
          company: string
          company_token: string
          cover_letter: string
          created_at: string
          error: string
          fields: NonNullable<Json>
          fit_pct: number | null
          id: number
          pass_id: string | null
          pass_refunded_at: string | null
          posting_id: string
          prepared_at: string | null
          questions: NonNullable<Json>
          questions_are_real: boolean
          release_refusal: string
          released_at: string | null
          resume_version_id: string | null
          sent_answers: NonNullable<Json>
          sent_evidence: string
          source: string
          status: string
          submitted_at: string | null
          submitted_via: string | null
          title: string
          uncertain_at: string | null
          updated_at: string
          user_id: string
          agent_pass_packet_gives_back: boolean | null
        }
        ComputedFields: "agent_pass_packet_gives_back"
        Insert: {
          answers?: NonNullable<Json>
          apply_url?: string
          attempts?: number
          blockers?: NonNullable<Json>
          claimable_at?: string | null
          claimed_at?: string | null
          claimed_by?: string
          company?: string
          company_token?: string
          cover_letter?: string
          created_at?: string
          error?: string
          fields?: NonNullable<Json>
          fit_pct?: number | null
          id?: never
          pass_id?: string | null
          pass_refunded_at?: string | null
          posting_id: string
          prepared_at?: string | null
          questions?: NonNullable<Json>
          questions_are_real?: boolean
          release_refusal?: string
          released_at?: string | null
          resume_version_id?: string | null
          sent_answers?: NonNullable<Json>
          sent_evidence?: string
          source?: string
          status?: string
          submitted_at?: string | null
          submitted_via?: string | null
          title?: string
          uncertain_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          apply_url?: string
          attempts?: number
          blockers?: NonNullable<Json>
          claimable_at?: string | null
          claimed_at?: string | null
          claimed_by?: string
          company?: string
          company_token?: string
          cover_letter?: string
          created_at?: string
          error?: string
          fields?: NonNullable<Json>
          fit_pct?: number | null
          id?: never
          pass_id?: string | null
          pass_refunded_at?: string | null
          posting_id?: string
          prepared_at?: string | null
          questions?: NonNullable<Json>
          questions_are_real?: boolean
          release_refusal?: string
          released_at?: string | null
          resume_version_id?: string | null
          sent_answers?: NonNullable<Json>
          sent_evidence?: string
          source?: string
          status?: string
          submitted_at?: string | null
          submitted_via?: string | null
          title?: string
          uncertain_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_submissions_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "agent_passes"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_subscribers: {
        Row: {
          current_period_end: string | null
          email: string
          status: string
          stripe_customer_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          current_period_end?: string | null
          email: string
          status?: string
          stripe_customer_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          current_period_end?: string | null
          email?: string
          status?: string
          stripe_customer_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      agent_worker_heartbeat: {
        Row: {
          claimed_total: number
          last_seen: string
          version: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_total?: number
          last_seen?: string
          version?: string
          worker_id: string
        }
        Update: {
          claimed_total?: number
          last_seen?: string
          version?: string
          worker_id?: string
        }
        Relationships: []
      }
      ai_response_cache: {
        Row: {
          cache_key: string
          created_at: string
          expires_at: string
          function_name: string
          hit_count: number
          id: string
          response: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          expires_at: string
          function_name: string
          hit_count?: number
          id?: string
          response: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          created_at?: string
          expires_at?: string
          function_name?: string
          hit_count?: number
          id?: string
          response?: NonNullable<Json>
        }
        Relationships: []
      }
      alert_log: {
        Row: {
          actual_value: number | null
          alert_type: string
          created_at: string
          id: string
          metric_name: string
          sent_successfully: boolean | null
          sent_to: string | null
          threshold_value: number | null
        }
        ComputedFields: never
        Insert: {
          actual_value?: number | null
          alert_type: string
          created_at?: string
          id?: string
          metric_name: string
          sent_successfully?: boolean | null
          sent_to?: string | null
          threshold_value?: number | null
        }
        Update: {
          actual_value?: number | null
          alert_type?: string
          created_at?: string
          id?: string
          metric_name?: string
          sent_successfully?: boolean | null
          sent_to?: string | null
          threshold_value?: number | null
        }
        Relationships: []
      }
      analysis_run_leases: {
        Row: {
          created_at: string
          expires_at: string
          holder: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          holder: string
          session_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          holder?: string
          session_id?: string
        }
        Relationships: []
      }
      analytics_daily: {
        Row: {
          country: string
          day: string
          device: string
          events: number
          is_bot: boolean
          members: number
          name: string
          route: string
          searches: number
          signed_in: boolean
          source_class: string
          visitors: number
        }
        ComputedFields: never
        Insert: {
          country?: string
          day: string
          device?: string
          events: number
          is_bot: boolean
          members: number
          name: string
          route?: string
          searches?: number
          signed_in: boolean
          source_class?: string
          visitors: number
        }
        Update: {
          country?: string
          day?: string
          device?: string
          events?: number
          is_bot?: boolean
          members?: number
          name?: string
          route?: string
          searches?: number
          signed_in?: boolean
          source_class?: string
          visitors?: number
        }
        Relationships: []
      }
      analytics_daily_actors: {
        Row: {
          all_searches: number
          applies: number
          clicks: number
          country: string
          day: string
          device: string
          errors: number
          events: number
          fits: number
          is_bot: boolean
          page_views: number
          saves: number
          searches: number
          sign_ups: number
          signed_in: boolean
          source_class: string
          user_id: string | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          all_searches?: number
          applies?: number
          clicks?: number
          country?: string
          day: string
          device?: string
          errors?: number
          events: number
          fits?: number
          is_bot: boolean
          page_views?: number
          saves?: number
          searches?: number
          sign_ups?: number
          signed_in: boolean
          source_class?: string
          user_id?: string | null
          visitor_id?: string | null
        }
        Update: {
          all_searches?: number
          applies?: number
          clicks?: number
          country?: string
          day?: string
          device?: string
          errors?: number
          events?: number
          fits?: number
          is_bot?: boolean
          page_views?: number
          saves?: number
          searches?: number
          sign_ups?: number
          signed_in?: boolean
          source_class?: string
          user_id?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      analytics_events: {
        Row: {
          at: string
          bot_reason: string | null
          browser: string | null
          consent: string
          country: string | null
          device: string | null
          element: string | null
          event_id: string
          is_bot: boolean
          language: string | null
          name: string
          os: string | null
          position: number | null
          props: NonNullable<Json>
          received_at: string
          referrer: string | null
          route: string | null
          screen: string | null
          search_id: string | null
          seq: number | null
          session_id: string | null
          source_class: string | null
          target_id: string | null
          target_kind: string | null
          timezone: string | null
          user_id: string | null
          utm_campaign: string | null
          utm_medium: string | null
          utm_source: string | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          bot_reason?: string | null
          browser?: string | null
          consent?: string
          country?: string | null
          device?: string | null
          element?: string | null
          event_id: string
          is_bot?: boolean
          language?: string | null
          name: string
          os?: string | null
          position?: number | null
          props?: NonNullable<Json>
          received_at?: string
          referrer?: string | null
          route?: string | null
          screen?: string | null
          search_id?: string | null
          seq?: number | null
          session_id?: string | null
          source_class?: string | null
          target_id?: string | null
          target_kind?: string | null
          timezone?: string | null
          user_id?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          visitor_id?: string | null
        }
        Update: {
          at?: string
          bot_reason?: string | null
          browser?: string | null
          consent?: string
          country?: string | null
          device?: string | null
          element?: string | null
          event_id?: string
          is_bot?: boolean
          language?: string | null
          name?: string
          os?: string | null
          position?: number | null
          props?: NonNullable<Json>
          received_at?: string
          referrer?: string | null
          route?: string | null
          screen?: string | null
          search_id?: string | null
          seq?: number | null
          session_id?: string | null
          source_class?: string | null
          target_id?: string | null
          target_kind?: string | null
          timezone?: string | null
          user_id?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      analytics_ingest_hours: {
        Row: {
          batches: number
          duplicate: number
          events: number
          hour: string
          invalid: number
          limited: number
          recorded: number
          sent: number
          sent_batches: number
          sent_gap: number
        }
        ComputedFields: never
        Insert: {
          batches?: number
          duplicate?: number
          events?: number
          hour: string
          invalid?: number
          limited?: number
          recorded?: number
          sent?: number
          sent_batches?: number
          sent_gap?: number
        }
        Update: {
          batches?: number
          duplicate?: number
          events?: number
          hour?: string
          invalid?: number
          limited?: number
          recorded?: number
          sent?: number
          sent_batches?: number
          sent_gap?: number
        }
        Relationships: []
      }
      analytics_ingest_refusals: {
        Row: {
          batches: number
          events: number
          hour: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          batches?: number
          events?: number
          hour: string
          reason: string
        }
        Update: {
          batches?: number
          events?: number
          hour?: string
          reason?: string
        }
        Relationships: []
      }
      analytics_rate: {
        Row: {
          bucket: string
          hour: string
          n: number
        }
        ComputedFields: never
        Insert: {
          bucket: string
          hour: string
          n?: number
        }
        Update: {
          bucket?: string
          hour?: string
          n?: number
        }
        Relationships: []
      }
      analytics_rollup_days: {
        Row: {
          day: string
          dirty_at: string | null
          dirty_n: number
          rolled_at: string | null
          rolled_n: number | null
        }
        ComputedFields: never
        Insert: {
          day: string
          dirty_at?: string | null
          dirty_n?: number
          rolled_at?: string | null
          rolled_n?: number | null
        }
        Update: {
          day?: string
          dirty_at?: string | null
          dirty_n?: number
          rolled_at?: string | null
          rolled_n?: number | null
        }
        Relationships: []
      }
      analytics_visitors: {
        Row: {
          browser: string | null
          country: string | null
          device: string | null
          events: number
          first_seen: string
          first_touch: Json | null
          is_bot: boolean
          language: string | null
          last_seen: string
          last_touch: Json | null
          os: string | null
          timezone: string | null
          user_id: string | null
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          browser?: string | null
          country?: string | null
          device?: string | null
          events?: number
          first_seen?: string
          first_touch?: Json | null
          is_bot?: boolean
          language?: string | null
          last_seen?: string
          last_touch?: Json | null
          os?: string | null
          timezone?: string | null
          user_id?: string | null
          visitor_id: string
        }
        Update: {
          browser?: string | null
          country?: string | null
          device?: string | null
          events?: number
          first_seen?: string
          first_touch?: Json | null
          is_bot?: boolean
          language?: string | null
          last_seen?: string
          last_touch?: Json | null
          os?: string | null
          timezone?: string | null
          user_id?: string | null
          visitor_id?: string
        }
        Relationships: []
      }
      api_expensive_meter: {
        Row: {
          endpoint: string
          span: string
          subject: string
          used: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          endpoint: string
          span: string
          subject: string
          used?: number
          window_start: string
        }
        Update: {
          endpoint?: string
          span?: string
          subject?: string
          used?: number
          window_start?: string
        }
        Relationships: []
      }
      api_fit_unscored: {
        Row: {
          calls: number
          day: string
          endpoint: string
          key_id: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          day: string
          endpoint: string
          key_id: string
        }
        Update: {
          calls?: number
          day?: string
          endpoint?: string
          key_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_fit_unscored_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      api_key_agent_mints: {
        Row: {
          created_at: string
          id: number
          mint_net: string | null
          paying: boolean
          user_id: string
          via: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          mint_net?: string | null
          paying?: boolean
          user_id: string
          via?: string
        }
        Update: {
          created_at?: string
          id?: never
          mint_net?: string | null
          paying?: boolean
          user_id?: string
          via?: string
        }
        Relationships: []
      }
      api_key_requests: {
        Row: {
          confirm_net: string | null
          confirmed_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          issued_key_id: string | null
          key_name: string | null
          mail_refused_at: string | null
          mailbox: string
          request_net: string | null
          terms_version: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          confirm_net?: string | null
          confirmed_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          issued_key_id?: string | null
          key_name?: string | null
          mail_refused_at?: string | null
          mailbox: string
          request_net?: string | null
          terms_version?: string | null
          token_hash: string
        }
        Update: {
          confirm_net?: string | null
          confirmed_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          issued_key_id?: string | null
          key_name?: string | null
          mail_refused_at?: string | null
          mailbox?: string
          request_net?: string | null
          terms_version?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_key_requests_issued_key_id_fkey"
            columns: ["issued_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          created_at: string
          daily_quota: number
          id: string
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          notes: string | null
          owner_email: string | null
          rate_per_min: number
          revoked_at: string | null
          tier: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_quota?: number
          id?: string
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          notes?: string | null
          owner_email?: string | null
          rate_per_min?: number
          revoked_at?: string | null
          tier?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          daily_quota?: number
          id?: string
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          notes?: string | null
          owner_email?: string | null
          rate_per_min?: number
          revoked_at?: string | null
          tier?: string
          user_id?: string | null
        }
        Relationships: []
      }
      api_quota: {
        Row: {
          calls: number
          day: string
          key_id: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          day: string
          key_id: string
        }
        Update: {
          calls?: number
          day?: string
          key_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_quota_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      api_rate: {
        Row: {
          calls: number
          key_id: string
          minute: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          key_id: string
          minute: string
        }
        Update: {
          calls?: number
          key_id?: string
          minute?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_rate_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      api_usage: {
        Row: {
          calls: number
          day: string
          endpoint: string
          key_id: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          day: string
          endpoint: string
          key_id: string
        }
        Update: {
          calls?: number
          day?: string
          endpoint?: string
          key_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_usage_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      application_form_cache: {
        Row: {
          form: NonNullable<Json>
          ok: boolean
          posting_id: string
          read_at: string
          vendor: string
        }
        ComputedFields: never
        Insert: {
          form?: NonNullable<Json>
          ok: boolean
          posting_id: string
          read_at?: string
          vendor: string
        }
        Update: {
          form?: NonNullable<Json>
          ok?: boolean
          posting_id?: string
          read_at?: string
          vendor?: string
        }
        Relationships: []
      }
      apply_tenant_walls: {
        Row: {
          checked_at: string
          company_token: string
          vendor: string
          walled: boolean
          walls: string[]
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          company_token: string
          vendor: string
          walled: boolean
          walls?: string[]
        }
        Update: {
          checked_at?: string
          company_token?: string
          vendor?: string
          walled?: boolean
          walls?: string[]
        }
        Relationships: []
      }
      career_path_past_buyers: {
        Row: {
          confirmed_at: string
          regenerate_until: string
          stripe_session_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          regenerate_until: string
          stripe_session_id: string
        }
        Update: {
          confirmed_at?: string
          regenerate_until?: string
          stripe_session_id?: string
        }
        Relationships: []
      }
      checkout_buyers: {
        Row: {
          checkout_function: string
          created_at: string
          network_key: string | null
          product_type: string | null
          stripe_session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          checkout_function: string
          created_at?: string
          network_key?: string | null
          product_type?: string | null
          stripe_session_id: string
          user_id?: string | null
        }
        Update: {
          checkout_function?: string
          created_at?: string
          network_key?: string | null
          product_type?: string | null
          stripe_session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      checkout_resume_refs: {
        Row: {
          created_at: string
          resume_session_id: string
          stripe_session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          resume_session_id: string
          stripe_session_id: string
        }
        Update: {
          created_at?: string
          resume_session_id?: string
          stripe_session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checkout_resume_refs_resume_session_id_fkey"
            columns: ["resume_session_id"]
            isOneToOne: false
            referencedRelation: "temp_resume_storage"
            referencedColumns: ["session_id"]
          },
        ]
      }
      checkout_starts: {
        Row: {
          amount_cents: number | null
          checkout_function: string
          created_at: string
          currency: string | null
          metadata: NonNullable<Json>
          mode: string | null
          origin_path: string | null
          product_id: string | null
          product_type: string
          stripe_session_id: string
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          checkout_function: string
          created_at?: string
          currency?: string | null
          metadata?: NonNullable<Json>
          mode?: string | null
          origin_path?: string | null
          product_id?: string | null
          product_type: string
          stripe_session_id: string
          visitor_id?: string | null
        }
        Update: {
          amount_cents?: number | null
          checkout_function?: string
          created_at?: string
          currency?: string | null
          metadata?: NonNullable<Json>
          mode?: string | null
          origin_path?: string | null
          product_id?: string | null
          product_type?: string
          stripe_session_id?: string
          visitor_id?: string | null
        }
        Relationships: []
      }
      client_write_budget: {
        Row: {
          bucket: string
          n: number
          scope: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          n: number
          scope: string
          window_start: string
        }
        Update: {
          bucket?: string
          n?: number
          scope?: string
          window_start?: string
        }
        Relationships: []
      }
      cohort_weekly_reports: {
        Row: {
          created_at: string
          id: string
          insights: string[] | null
          report_data: NonNullable<Json>
          report_date: string
          top_segments: NonNullable<Json>
          top_traffic_sources: NonNullable<Json>
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          insights?: string[] | null
          report_data: NonNullable<Json>
          report_date?: string
          top_segments?: NonNullable<Json>
          top_traffic_sources?: NonNullable<Json>
          week_end: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          insights?: string[] | null
          report_data?: NonNullable<Json>
          report_date?: string
          top_segments?: NonNullable<Json>
          top_traffic_sources?: NonNullable<Json>
          week_end?: string
          week_start?: string
        }
        Relationships: []
      }
      company_claims: {
        Row: {
          company_name: string | null
          company_token: string
          contact_name: string | null
          created_at: string
          domain_match: boolean
          id: string
          last_sent_at: string | null
          locale: string | null
          note: string | null
          owner_approved_at: string | null
          status: string
          verified_at: string | null
          verify_token: string
          website: string | null
          work_email: string
        }
        ComputedFields: never
        Insert: {
          company_name?: string | null
          company_token: string
          contact_name?: string | null
          created_at?: string
          domain_match?: boolean
          id?: string
          last_sent_at?: string | null
          locale?: string | null
          note?: string | null
          owner_approved_at?: string | null
          status?: string
          verified_at?: string | null
          verify_token?: string
          website?: string | null
          work_email: string
        }
        Update: {
          company_name?: string | null
          company_token?: string
          contact_name?: string | null
          created_at?: string
          domain_match?: boolean
          id?: string
          last_sent_at?: string | null
          locale?: string | null
          note?: string | null
          owner_approved_at?: string | null
          status?: string
          verified_at?: string | null
          verify_token?: string
          website?: string | null
          work_email?: string
        }
        Relationships: []
      }
      company_fact_cache: {
        Row: {
          company_token: string
          computed_at: string
          facts: Json | null
          kind: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          computed_at?: string
          facts?: Json | null
          kind: string
        }
        Update: {
          company_token?: string
          computed_at?: string
          facts?: Json | null
          kind?: string
        }
        Relationships: []
      }
      company_financials: {
        Row: {
          cik: number
          currency: string
          exchange: string
          matched_source: string | null
          sec_name: string
          series: NonNullable<Json>
          slug: string
          ticker: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cik: number
          currency?: string
          exchange?: string
          matched_source?: string | null
          sec_name?: string
          series?: NonNullable<Json>
          slug: string
          ticker: string
          updated_at?: string
        }
        Update: {
          cik?: number
          currency?: string
          exchange?: string
          matched_source?: string | null
          sec_name?: string
          series?: NonNullable<Json>
          slug?: string
          ticker?: string
          updated_at?: string
        }
        Relationships: []
      }
      company_name_evidence: {
        Row: {
          display_name: string
          evidence: string[]
          quote: string
          read_on: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          display_name: string
          evidence: string[]
          quote: string
          read_on: string
          slug: string
        }
        Update: {
          display_name?: string
          evidence?: string[]
          quote?: string
          read_on?: string
          slug?: string
        }
        Relationships: []
      }
      company_name_overrides: {
        Row: {
          added_at: string
          display_name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          display_name: string
          slug: string
        }
        Update: {
          added_at?: string
          display_name?: string
          slug?: string
        }
        Relationships: []
      }
      company_profiles: {
        Row: {
          as_of: string | null
          company_token: string
          employee_basis: string
          employee_count: number
          yc_batch: string | null
        }
        ComputedFields: never
        Insert: {
          as_of?: string | null
          company_token: string
          employee_basis: string
          employee_count: number
          yc_batch?: string | null
        }
        Update: {
          as_of?: string | null
          company_token?: string
          employee_basis?: string
          employee_count?: number
          yc_batch?: string | null
        }
        Relationships: []
      }
      daily_scan_stats: {
        Row: {
          date: string
          free_scan_count: number
          paid_scan_count: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          date?: string
          free_scan_count?: number
          paid_scan_count?: number
          updated_at?: string | null
        }
        Update: {
          date?: string
          free_scan_count?: number
          paid_scan_count?: number
          updated_at?: string | null
        }
        Relationships: []
      }
      detection_telemetry: {
        Row: {
          confidence: string | null
          created_at: string
          grounding_drops: number | null
          id: string
          industry: string | null
          margin_ratio: number | null
          source: string | null
          tiebreaker_used: boolean | null
          transition_detected: boolean | null
          used_fallback: boolean | null
        }
        ComputedFields: never
        Insert: {
          confidence?: string | null
          created_at?: string
          grounding_drops?: number | null
          id?: string
          industry?: string | null
          margin_ratio?: number | null
          source?: string | null
          tiebreaker_used?: boolean | null
          transition_detected?: boolean | null
          used_fallback?: boolean | null
        }
        Update: {
          confidence?: string | null
          created_at?: string
          grounding_drops?: number | null
          id?: string
          industry?: string | null
          margin_ratio?: number | null
          source?: string | null
          tiebreaker_used?: boolean | null
          transition_detected?: boolean | null
          used_fallback?: boolean | null
        }
        Relationships: []
      }
      email_logs: {
        Row: {
          created_at: string
          email_type: string
          error_message: string | null
          id: string
          metadata: Json | null
          recipient: string
          status: string
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_type: string
          error_message?: string | null
          id?: string
          metadata?: Json | null
          recipient: string
          status?: string
          subject?: string | null
        }
        Update: {
          created_at?: string
          email_type?: string
          error_message?: string | null
          id?: string
          metadata?: Json | null
          recipient?: string
          status?: string
          subject?: string | null
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          provider_message_id: string | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          provider_message_id?: string | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          provider_message_id?: string | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      employer_perk_audit_draws: {
        Row: {
          drawn_at: string
          drawn_rows: number
          extractor_version: number
          id: number
          perk: string
          recorded_at: string | null
          recorded_mode: string | null
        }
        ComputedFields: never
        Insert: {
          drawn_at?: string
          drawn_rows: number
          extractor_version: number
          id?: number
          perk: string
          recorded_at?: string | null
          recorded_mode?: string | null
        }
        Update: {
          drawn_at?: string
          drawn_rows?: number
          extractor_version?: number
          id?: number
          perk?: string
          recorded_at?: string | null
          recorded_mode?: string | null
        }
        Relationships: []
      }
      employer_perk_board_flags: {
        Row: {
          as_of: string
          company_token: string
          flag: string
          postings: number
          share: number
          source: string
        }
        ComputedFields: never
        Insert: {
          as_of?: string
          company_token: string
          flag: string
          postings: number
          share: number
          source: string
        }
        Update: {
          as_of?: string
          company_token?: string
          flag?: string
          postings?: number
          share?: number
          source?: string
        }
        Relationships: []
      }
      employer_perk_lines: {
        Row: {
          first_seen_at: string
          last_seen_at: string
          line: string
          line_hash: string
          pto_days: number | null
          pto_plus_holidays: boolean
        }
        ComputedFields: never
        Insert: {
          first_seen_at?: string
          last_seen_at?: string
          line: string
          line_hash: string
          pto_days?: number | null
          pto_plus_holidays?: boolean
        }
        Update: {
          first_seen_at?: string
          last_seen_at?: string
          line?: string
          line_hash?: string
          pto_days?: number | null
          pto_plus_holidays?: boolean
        }
        Relationships: []
      }
      employer_perk_postings: {
        Row: {
          agency: boolean
          company_token: string
          country: string | null
          english: boolean
          extracted_at: string
          extractor_version: number
          franchise: boolean
          perks_n: number
          perks_q: number
          perks_y: number
          posting_id: string
          quote_line_hash: string[] | null
          read_had_description: boolean | null
          read_title_md5: string | null
          readable: boolean
          source: string
          text_hash: string | null
        }
        ComputedFields: never
        Insert: {
          agency?: boolean
          company_token: string
          country?: string | null
          english?: boolean
          extracted_at?: string
          extractor_version: number
          franchise?: boolean
          perks_n?: number
          perks_q?: number
          perks_y?: number
          posting_id: string
          quote_line_hash?: string[] | null
          read_had_description?: boolean | null
          read_title_md5?: string | null
          readable: boolean
          source: string
          text_hash?: string | null
        }
        Update: {
          agency?: boolean
          company_token?: string
          country?: string | null
          english?: boolean
          extracted_at?: string
          extractor_version?: number
          franchise?: boolean
          perks_n?: number
          perks_q?: number
          perks_y?: number
          posting_id?: string
          quote_line_hash?: string[] | null
          read_had_description?: boolean | null
          read_title_md5?: string | null
          readable?: boolean
          source?: string
          text_hash?: string | null
        }
        Relationships: []
      }
      employer_perk_rollup_state: {
        Row: {
          boards: number
          chunks: number
          id: boolean
          lap_cursor: string | null
          lap_finished_at: string | null
          lap_started_at: string | null
          ms_per_krow: number | null
          rows_written: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          boards?: number
          chunks?: number
          id?: boolean
          lap_cursor?: string | null
          lap_finished_at?: string | null
          lap_started_at?: string | null
          ms_per_krow?: number | null
          rows_written?: number
          updated_at?: string
        }
        Update: {
          boards?: number
          chunks?: number
          id?: boolean
          lap_cursor?: string | null
          lap_finished_at?: string | null
          lap_started_at?: string | null
          ms_per_krow?: number | null
          rows_written?: number
          updated_at?: string
        }
        Relationships: []
      }
      employer_perk_rollups: {
        Row: {
          as_of: string
          company_token: string
          country: string
          extractor_version: number | null
          k: number
          n: number
          perk: string
          qualified_share: number
          quote_hash: string | null
          quote_posting_id: string | null
          source: string
          standard_text: boolean
        }
        ComputedFields: never
        Insert: {
          as_of?: string
          company_token: string
          country: string
          extractor_version?: number | null
          k: number
          n: number
          perk: string
          qualified_share?: number
          quote_hash?: string | null
          quote_posting_id?: string | null
          source: string
          standard_text?: boolean
        }
        Update: {
          as_of?: string
          company_token?: string
          country?: string
          extractor_version?: number | null
          k?: number
          n?: number
          perk?: string
          qualified_share?: number
          quote_hash?: string | null
          quote_posting_id?: string | null
          source?: string
          standard_text?: boolean
        }
        Relationships: []
      }
      employer_perk_sweep_boards: {
        Row: {
          company_token: string
          cursor_id: string | null
          open_roles: number
          queued_at: string
          swept_at: string | null
          swept_version: number | null
        }
        ComputedFields: never
        Insert: {
          company_token: string
          cursor_id?: string | null
          open_roles?: number
          queued_at?: string
          swept_at?: string | null
          swept_version?: number | null
        }
        Update: {
          company_token?: string
          cursor_id?: string | null
          open_roles?: number
          queued_at?: string
          swept_at?: string | null
          swept_version?: number | null
        }
        Relationships: []
      }
      employer_profile_config: {
        Row: {
          id: boolean
          note: string | null
          publish_paused: boolean
          rollup_chunk: number
          suppressed_sources: string[]
          sweep_batch: number
          sweep_paused: boolean
          sweep_wall_ms: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          note?: string | null
          publish_paused?: boolean
          rollup_chunk?: number
          suppressed_sources?: string[]
          sweep_batch?: number
          sweep_paused?: boolean
          sweep_wall_ms?: number
          updated_at?: string
        }
        Update: {
          id?: boolean
          note?: string | null
          publish_paused?: boolean
          rollup_chunk?: number
          suppressed_sources?: string[]
          sweep_batch?: number
          sweep_paused?: boolean
          sweep_wall_ms?: number
          updated_at?: string
        }
        Relationships: []
      }
      employer_profile_leases: {
        Row: {
          expires_at: string
          holder: string
          name: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          holder: string
          name: string
        }
        Update: {
          expires_at?: string
          holder?: string
          name?: string
        }
        Relationships: []
      }
      employer_profile_perk_publish: {
        Row: {
          audit_correct: number | null
          audit_draw_id: number | null
          audit_drawn_at: string | null
          audit_judged: number | null
          audit_mode: string | null
          audit_note: string | null
          audited_version: number | null
          bit: number
          counts: string
          last_audited_at: string | null
          perk: string
          published: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audit_correct?: number | null
          audit_draw_id?: number | null
          audit_drawn_at?: string | null
          audit_judged?: number | null
          audit_mode?: string | null
          audit_note?: string | null
          audited_version?: number | null
          bit: number
          counts: string
          last_audited_at?: string | null
          perk: string
          published?: boolean
          updated_at?: string
        }
        Update: {
          audit_correct?: number | null
          audit_draw_id?: number | null
          audit_drawn_at?: string | null
          audit_judged?: number | null
          audit_mode?: string | null
          audit_note?: string | null
          audited_version?: number | null
          bit?: number
          counts?: string
          last_audited_at?: string | null
          perk?: string
          published?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      employer_profile_runs: {
        Row: {
          boards: number | null
          build: string | null
          extract_ms: number | null
          finished_at: string | null
          id: number
          kind: string
          lines_written: number | null
          note: string | null
          ok: boolean | null
          postings_read: number | null
          postings_written: number | null
          started_at: string
        }
        ComputedFields: never
        Insert: {
          boards?: number | null
          build?: string | null
          extract_ms?: number | null
          finished_at?: string | null
          id?: number
          kind: string
          lines_written?: number | null
          note?: string | null
          ok?: boolean | null
          postings_read?: number | null
          postings_written?: number | null
          started_at?: string
        }
        Update: {
          boards?: number | null
          build?: string | null
          extract_ms?: number | null
          finished_at?: string | null
          id?: number
          kind?: string
          lines_written?: number | null
          note?: string | null
          ok?: boolean | null
          postings_read?: number | null
          postings_written?: number | null
          started_at?: string
        }
        Relationships: []
      }
      error_telemetry: {
        Row: {
          context: Json | null
          created_at: string
          error_code: string
          error_message: string | null
          error_type: string
          function_name: string | null
          http_status: number | null
          id: string
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: Json | null
          created_at?: string
          error_code: string
          error_message?: string | null
          error_type: string
          function_name?: string | null
          http_status?: number | null
          id?: string
          visitor_id?: string | null
        }
        Update: {
          context?: Json | null
          created_at?: string
          error_code?: string
          error_message?: string | null
          error_type?: string
          function_name?: string | null
          http_status?: number | null
          id?: string
          visitor_id?: string | null
        }
        Relationships: []
      }
      free_scan_leads: {
        Row: {
          ats_score_estimate: number | null
          created_at: string
          email: string
          id: string
          industry: string | null
        }
        ComputedFields: never
        Insert: {
          ats_score_estimate?: number | null
          created_at?: string
          email: string
          id?: string
          industry?: string | null
        }
        Update: {
          ats_score_estimate?: number | null
          created_at?: string
          email?: string
          id?: string
          industry?: string | null
        }
        Relationships: []
      }
      heartbeat_results: {
        Row: {
          checks_passed: Json | null
          created_at: string
          error_message: string | null
          function_name: string
          id: string
          metadata: Json | null
          response_time_ms: number | null
          status: string
          test_passed: boolean
        }
        ComputedFields: never
        Insert: {
          checks_passed?: Json | null
          created_at?: string
          error_message?: string | null
          function_name: string
          id?: string
          metadata?: Json | null
          response_time_ms?: number | null
          status: string
          test_passed: boolean
        }
        Update: {
          checks_passed?: Json | null
          created_at?: string
          error_message?: string | null
          function_name?: string
          id?: string
          metadata?: Json | null
          response_time_ms?: number | null
          status?: string
          test_passed?: boolean
        }
        Relationships: []
      }
      industry_corrections: {
        Row: {
          ai_suggested_industry: string | null
          corrected_industry: string
          created_at: string
          detection_source: string | null
          id: string
          ip_country: string | null
          original_confidence: string | null
          original_industry: string
          resume_text_length: number | null
          server_signals: string[] | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          ai_suggested_industry?: string | null
          corrected_industry: string
          created_at?: string
          detection_source?: string | null
          id?: string
          ip_country?: string | null
          original_confidence?: string | null
          original_industry: string
          resume_text_length?: number | null
          server_signals?: string[] | null
          visitor_id?: string | null
        }
        Update: {
          ai_suggested_industry?: string | null
          corrected_industry?: string
          created_at?: string
          detection_source?: string | null
          id?: string
          ip_country?: string | null
          original_confidence?: string | null
          original_industry?: string
          resume_text_length?: number | null
          server_signals?: string[] | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      industry_detection_metrics: {
        Row: {
          ai_suggested_industry: string | null
          alternative_industries: Json | null
          created_at: string
          detection_duration_ms: number | null
          detection_source: string
          final_confidence: string
          final_industry: string
          id: string
          ip_country: string | null
          matched_context_patterns: boolean | null
          matched_skill_count: number | null
          matched_title_patterns: string[] | null
          resume_text_length: number
          server_ai_match: boolean | null
          server_ai_parent_match: boolean | null
          server_confidence: string
          server_industry: string
          server_parent_industry: string | null
          server_score: number
          server_signals: string[] | null
          server_sub_industry: string | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          ai_suggested_industry?: string | null
          alternative_industries?: Json | null
          created_at?: string
          detection_duration_ms?: number | null
          detection_source: string
          final_confidence: string
          final_industry: string
          id?: string
          ip_country?: string | null
          matched_context_patterns?: boolean | null
          matched_skill_count?: number | null
          matched_title_patterns?: string[] | null
          resume_text_length: number
          server_ai_match?: boolean | null
          server_ai_parent_match?: boolean | null
          server_confidence: string
          server_industry: string
          server_parent_industry?: string | null
          server_score: number
          server_signals?: string[] | null
          server_sub_industry?: string | null
          visitor_id?: string | null
        }
        Update: {
          ai_suggested_industry?: string | null
          alternative_industries?: Json | null
          created_at?: string
          detection_duration_ms?: number | null
          detection_source?: string
          final_confidence?: string
          final_industry?: string
          id?: string
          ip_country?: string | null
          matched_context_patterns?: boolean | null
          matched_skill_count?: number | null
          matched_title_patterns?: string[] | null
          resume_text_length?: number
          server_ai_match?: boolean | null
          server_ai_parent_match?: boolean | null
          server_confidence?: string
          server_industry?: string
          server_parent_industry?: string | null
          server_score?: number
          server_signals?: string[] | null
          server_sub_industry?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      job_alert_sent: {
        Row: {
          alert_id: string
          posting_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          alert_id: string
          posting_id: string
          sent_at?: string
        }
        Update: {
          alert_id?: string
          posting_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_alert_sent_alert_id_fkey"
            columns: ["alert_id"]
            isOneToOne: false
            referencedRelation: "job_alerts"
            referencedColumns: ["id"]
          },
        ]
      }
      job_alerts: {
        Row: {
          alert_key: string
          cadence: string
          confirm_sent_at: string | null
          confirm_token_hash: string | null
          confirm_token_hash_prev: string | null
          confirmed_at: string | null
          created_at: string
          email: string
          id: string
          ip_hash: string | null
          kind: string
          label: string
          last_attempted_at: string | null
          last_sent_at: string | null
          locale: string | null
          page: string | null
          params: NonNullable<Json>
          paused_until: string | null
          status: string
          unsubscribed_at: string | null
        }
        ComputedFields: never
        Insert: {
          alert_key: string
          cadence?: string
          confirm_sent_at?: string | null
          confirm_token_hash?: string | null
          confirm_token_hash_prev?: string | null
          confirmed_at?: string | null
          created_at?: string
          email: string
          id?: string
          ip_hash?: string | null
          kind?: string
          label: string
          last_attempted_at?: string | null
          last_sent_at?: string | null
          locale?: string | null
          page?: string | null
          params?: NonNullable<Json>
          paused_until?: string | null
          status?: string
          unsubscribed_at?: string | null
        }
        Update: {
          alert_key?: string
          cadence?: string
          confirm_sent_at?: string | null
          confirm_token_hash?: string | null
          confirm_token_hash_prev?: string | null
          confirmed_at?: string | null
          created_at?: string
          email?: string
          id?: string
          ip_hash?: string | null
          kind?: string
          label?: string
          last_attempted_at?: string | null
          last_sent_at?: string | null
          locale?: string | null
          page?: string | null
          params?: NonNullable<Json>
          paused_until?: string | null
          status?: string
          unsubscribed_at?: string | null
        }
        Relationships: []
      }
      job_board_aged_out: {
        Row: {
          aged_at: string
          company_token: string | null
          id: string
          posted_at: string | null
          source: string | null
        }
        ComputedFields: never
        Insert: {
          aged_at?: string
          company_token?: string | null
          id: string
          posted_at?: string | null
          source?: string | null
        }
        Update: {
          aged_at?: string
          company_token?: string | null
          id?: string
          posted_at?: string | null
          source?: string | null
        }
        Relationships: []
      }
      job_board_anon_hourly: {
        Row: {
          bare_calls: number
          bucket: string
          country: string
          hour_utc: string
          kind: string
          over_cap: number
          within_cap: number
        }
        ComputedFields: never
        Insert: {
          bare_calls?: number
          bucket: string
          country: string
          hour_utc: string
          kind: string
          over_cap?: number
          within_cap?: number
        }
        Update: {
          bare_calls?: number
          bucket?: string
          country?: string
          hour_utc?: string
          kind?: string
          over_cap?: number
          within_cap?: number
        }
        Relationships: []
      }
      job_board_anon_meter: {
        Row: {
          bucket: string
          day_utc: string
          last_call_over: boolean
          over_cap: number
          within_cap: number
        }
        ComputedFields: never
        Insert: {
          bucket: string
          day_utc: string
          last_call_over?: boolean
          over_cap?: number
          within_cap?: number
        }
        Update: {
          bucket?: string
          day_utc?: string
          last_call_over?: boolean
          over_cap?: number
          within_cap?: number
        }
        Relationships: []
      }
      job_board_anon_net_hourly: {
        Row: {
          hour_utc: string
          kind: string
          net: string
          over_cap: number
          pass: string
          within_cap: number
        }
        ComputedFields: never
        Insert: {
          hour_utc: string
          kind: string
          net: string
          over_cap?: number
          pass: string
          within_cap?: number
        }
        Update: {
          hour_utc?: string
          kind?: string
          net?: string
          over_cap?: number
          pass?: string
          within_cap?: number
        }
        Relationships: []
      }
      job_board_board_observability: {
        Row: {
          as_of: string
          bucket: string
          company_token: string
          lap_w0: string | null
        }
        ComputedFields: never
        Insert: {
          as_of?: string
          bucket: string
          company_token: string
          lap_w0?: string | null
        }
        Update: {
          as_of?: string
          bucket?: string
          company_token?: string
          lap_w0?: string | null
        }
        Relationships: []
      }
      job_board_board_state: {
        Row: {
          aged_31_60: number | null
          aged_61_90: number | null
          aged_91_180: number | null
          aged_over_180: number | null
          aged_undated: number | null
          company_token: string
          feed_total: number | null
          live_count: number | null
          observed_at: string
          observed_on: string
          source: string
          state: string
          stored_count: number | null
        }
        ComputedFields: never
        Insert: {
          aged_31_60?: number | null
          aged_61_90?: number | null
          aged_91_180?: number | null
          aged_over_180?: number | null
          aged_undated?: number | null
          company_token: string
          feed_total?: number | null
          live_count?: number | null
          observed_at?: string
          observed_on?: string
          source?: string
          state?: string
          stored_count?: number | null
        }
        Update: {
          aged_31_60?: number | null
          aged_61_90?: number | null
          aged_91_180?: number | null
          aged_over_180?: number | null
          aged_undated?: number | null
          company_token?: string
          feed_total?: number | null
          live_count?: number | null
          observed_at?: string
          observed_on?: string
          source?: string
          state?: string
          stored_count?: number | null
        }
        Relationships: []
      }
      job_board_board_watch: {
        Row: {
          company_token: string
          first_observed_basis: string
          first_observed_on: string
          is_censored: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          first_observed_basis: string
          first_observed_on: string
          is_censored?: boolean
          updated_at?: string
        }
        Update: {
          company_token?: string
          first_observed_basis?: string
          first_observed_on?: string
          is_censored?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      job_board_category_anchors: {
        Row: {
          embedding: string
          field: string
          id: string
          loaded_at: string
          title: string
          version: string
        }
        ComputedFields: never
        Insert: {
          embedding: string
          field: string
          id: string
          loaded_at?: string
          title: string
          version: string
        }
        Update: {
          embedding?: string
          field?: string
          id?: string
          loaded_at?: string
          title?: string
          version?: string
        }
        Relationships: []
      }
      job_board_click_rollup: {
        Row: {
          apply_clicks: number
          category: string
          clicks: number
          company_token: string
          day: string
          p50_position: number | null
          rolled_at: string
          salary_known_clicks: number
          salary_present_clicks: number
        }
        ComputedFields: never
        Insert: {
          apply_clicks?: number
          category: string
          clicks?: number
          company_token: string
          day: string
          p50_position?: number | null
          rolled_at?: string
          salary_known_clicks?: number
          salary_present_clicks?: number
        }
        Update: {
          apply_clicks?: number
          category?: string
          clicks?: number
          company_token?: string
          day?: string
          p50_position?: number | null
          rolled_at?: string
          salary_known_clicks?: number
          salary_present_clicks?: number
        }
        Relationships: []
      }
      job_board_closure_repairs: {
        Row: {
          event_id: number
          marked_at: string
          repair: string
        }
        ComputedFields: never
        Insert: {
          event_id: number
          marked_at?: string
          repair: string
        }
        Update: {
          event_id?: number
          marked_at?: string
          repair?: string
        }
        Relationships: []
      }
      job_board_closure_rollup: {
        Row: {
          backfill_n: number | null
          category: string
          company: string
          company_token: string
          dated_n: number | null
          fills: number
          first_closed_at: string | null
          last_closed_at: string | null
          month: string
          p50_days_open: number | null
          p75_days_open: number | null
          relists: number
          rolled_at: string
          suspect_n: number
        }
        ComputedFields: never
        Insert: {
          backfill_n?: number | null
          category?: string
          company?: string
          company_token: string
          dated_n?: number | null
          fills?: number
          first_closed_at?: string | null
          last_closed_at?: string | null
          month: string
          p50_days_open?: number | null
          p75_days_open?: number | null
          relists?: number
          rolled_at?: string
          suspect_n?: number
        }
        Update: {
          backfill_n?: number | null
          category?: string
          company?: string
          company_token?: string
          dated_n?: number | null
          fills?: number
          first_closed_at?: string | null
          last_closed_at?: string | null
          month?: string
          p50_days_open?: number | null
          p75_days_open?: number | null
          relists?: number
          rolled_at?: string
          suspect_n?: number
        }
        Relationships: []
      }
      job_board_closures: {
        Row: {
          absence_basis: string | null
          batch_live_before: number | null
          batch_removed: number | null
          category: string
          closed_at: string
          closure_kind: string | null
          company: string
          company_token: string
          country: string | null
          department: string | null
          employment_type: string | null
          event_id: number
          experience_band: string | null
          first_seen: string | null
          min_years: number | null
          posted_at: string | null
          posting_id: string
          region_code: string | null
          salary_currency: string | null
          salary_max_annual: number | null
          salary_min_annual: number | null
          salary_period: string | null
          source: string
          superseded: boolean
          suspect: boolean
          title: string
          work_mode: string | null
        }
        ComputedFields: never
        Insert: {
          absence_basis?: string | null
          batch_live_before?: number | null
          batch_removed?: number | null
          category?: string
          closed_at?: string
          closure_kind?: string | null
          company?: string
          company_token: string
          country?: string | null
          department?: string | null
          employment_type?: string | null
          event_id?: never
          experience_band?: string | null
          first_seen?: string | null
          min_years?: number | null
          posted_at?: string | null
          posting_id: string
          region_code?: string | null
          salary_currency?: string | null
          salary_max_annual?: number | null
          salary_min_annual?: number | null
          salary_period?: string | null
          source: string
          superseded?: boolean
          suspect?: boolean
          title?: string
          work_mode?: string | null
        }
        Update: {
          absence_basis?: string | null
          batch_live_before?: number | null
          batch_removed?: number | null
          category?: string
          closed_at?: string
          closure_kind?: string | null
          company?: string
          company_token?: string
          country?: string | null
          department?: string | null
          employment_type?: string | null
          event_id?: never
          experience_band?: string | null
          first_seen?: string | null
          min_years?: number | null
          posted_at?: string | null
          posting_id?: string
          region_code?: string | null
          salary_currency?: string | null
          salary_max_annual?: number | null
          salary_min_annual?: number | null
          salary_period?: string | null
          source?: string
          superseded?: boolean
          suspect?: boolean
          title?: string
          work_mode?: string | null
        }
        Relationships: []
      }
      job_board_company_dim_snapshots: {
        Row: {
          company_token: string
          dimension: string
          roles_served: number
          roles_stored: number
          snapshot_date: string
          value: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          dimension: string
          roles_served?: number
          roles_stored?: number
          snapshot_date: string
          value: string
        }
        Update: {
          company_token?: string
          dimension?: string
          roles_served?: number
          roles_stored?: number
          snapshot_date?: string
          value?: string
        }
        Relationships: []
      }
      job_board_company_flow: {
        Row: {
          arrivals_corroborated: number
          arrivals_dated: number
          arrivals_observed: number
          collected_at: string
          company_token: string
          departures_aged_out: number
          departures_backdated: number
          departures_dormant: number
          departures_removed: number
          departures_total: number
          departures_untracked: number
          feed_total: number | null
          flow_date: string
          prev_observed_on: string | null
          read_state: string | null
          served_start: number | null
          source: string | null
          stored_start: number | null
          watch_basis: string | null
          watch_censored: boolean | null
          watch_since: string | null
        }
        ComputedFields: never
        Insert: {
          arrivals_corroborated?: number
          arrivals_dated?: number
          arrivals_observed?: number
          collected_at?: string
          company_token: string
          departures_aged_out?: number
          departures_backdated?: number
          departures_dormant?: number
          departures_removed?: number
          departures_total?: number
          departures_untracked?: number
          feed_total?: number | null
          flow_date: string
          prev_observed_on?: string | null
          read_state?: string | null
          served_start?: number | null
          source?: string | null
          stored_start?: number | null
          watch_basis?: string | null
          watch_censored?: boolean | null
          watch_since?: string | null
        }
        Update: {
          arrivals_corroborated?: number
          arrivals_dated?: number
          arrivals_observed?: number
          collected_at?: string
          company_token?: string
          departures_aged_out?: number
          departures_backdated?: number
          departures_dormant?: number
          departures_removed?: number
          departures_total?: number
          departures_untracked?: number
          feed_total?: number | null
          flow_date?: string
          prev_observed_on?: string | null
          read_state?: string | null
          served_start?: number | null
          source?: string | null
          stored_start?: number | null
          watch_basis?: string | null
          watch_censored?: boolean | null
          watch_since?: string | null
        }
        Relationships: []
      }
      job_board_company_snapshots: {
        Row: {
          company: string
          company_token: string
          open_roles: number
          open_roles_served: number | null
          snapshot_date: string
        }
        ComputedFields: never
        Insert: {
          company?: string
          company_token: string
          open_roles?: number
          open_roles_served?: number | null
          snapshot_date: string
        }
        Update: {
          company?: string
          company_token?: string
          open_roles?: number
          open_roles_served?: number | null
          snapshot_date?: string
        }
        Relationships: []
      }
      job_board_embed_requeue: {
        Row: {
          id: string
          queued_at: string
        }
        ComputedFields: never
        Insert: {
          id: string
          queued_at?: string
        }
        Update: {
          id?: string
          queued_at?: string
        }
        Relationships: []
      }
      job_board_embeddings: {
        Row: {
          embedded_desc: boolean
          embedding: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          embedded_desc?: boolean
          embedding: string
          id: string
          updated_at?: string
        }
        Update: {
          embedded_desc?: boolean
          embedding?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_board_embeddings_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "job_board_postings"
            referencedColumns: ["id"]
          },
        ]
      }
      job_board_exit_rollup: {
        Row: {
          category: string
          company_token: string
          country: string
          dim_counts: NonNullable<Json>
          exit_reason: string
          exits: number
          first_exited_at: string | null
          last_exited_at: string | null
          month: string
          n_basis_unrecorded: number
          n_discovered: number
          n_salary_disclosed: number
          n_stated: number
          p50_days_discovered: number | null
          p50_days_stated: number | null
          p50_salary_min_annual: number | null
          p75_days_discovered: number | null
          p75_days_stated: number | null
          rolled_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          company_token: string
          country?: string
          dim_counts?: NonNullable<Json>
          exit_reason: string
          exits?: number
          first_exited_at?: string | null
          last_exited_at?: string | null
          month: string
          n_basis_unrecorded?: number
          n_discovered?: number
          n_salary_disclosed?: number
          n_stated?: number
          p50_days_discovered?: number | null
          p50_days_stated?: number | null
          p50_salary_min_annual?: number | null
          p75_days_discovered?: number | null
          p75_days_stated?: number | null
          rolled_at?: string
        }
        Update: {
          category?: string
          company_token?: string
          country?: string
          dim_counts?: NonNullable<Json>
          exit_reason?: string
          exits?: number
          first_exited_at?: string | null
          last_exited_at?: string | null
          month?: string
          n_basis_unrecorded?: number
          n_discovered?: number
          n_salary_disclosed?: number
          n_stated?: number
          p50_days_discovered?: number | null
          p50_days_stated?: number | null
          p50_salary_min_annual?: number | null
          p75_days_discovered?: number | null
          p75_days_stated?: number | null
          rolled_at?: string
        }
        Relationships: []
      }
      job_board_exits: {
        Row: {
          category: string
          company: string | null
          company_token: string
          country: string | null
          days_on_board: number | null
          department: string | null
          employment_type: string | null
          event_id: number
          exit_basis: string | null
          exit_reason: string
          exited_at: string
          experience_band: string | null
          min_years: number | null
          origin_basis: string | null
          posted_at: string | null
          posting_id: string
          region_code: string | null
          salary_currency: string | null
          salary_max_annual: number | null
          salary_min_annual: number | null
          salary_period: string | null
          source: string
          title: string | null
          work_mode: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          company?: string | null
          company_token: string
          country?: string | null
          days_on_board?: number | null
          department?: string | null
          employment_type?: string | null
          event_id?: never
          exit_basis?: string | null
          exit_reason: string
          exited_at?: string
          experience_band?: string | null
          min_years?: number | null
          origin_basis?: string | null
          posted_at?: string | null
          posting_id: string
          region_code?: string | null
          salary_currency?: string | null
          salary_max_annual?: number | null
          salary_min_annual?: number | null
          salary_period?: string | null
          source: string
          title?: string | null
          work_mode?: string | null
        }
        Update: {
          category?: string
          company?: string | null
          company_token?: string
          country?: string | null
          days_on_board?: number | null
          department?: string | null
          employment_type?: string | null
          event_id?: never
          exit_basis?: string | null
          exit_reason?: string
          exited_at?: string
          experience_band?: string | null
          min_years?: number | null
          origin_basis?: string | null
          posted_at?: string | null
          posting_id?: string
          region_code?: string | null
          salary_currency?: string | null
          salary_max_annual?: number | null
          salary_min_annual?: number | null
          salary_period?: string | null
          source?: string
          title?: string | null
          work_mode?: string | null
        }
        Relationships: []
      }
      job_board_field_changes: {
        Row: {
          company_token: string
          field: string
          id: number
          new_value: string | null
          observed_at: string
          old_value: string | null
          posting_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          company_token?: string
          field: string
          id?: never
          new_value?: string | null
          observed_at?: string
          old_value?: string | null
          posting_id: string
          source?: string
        }
        Update: {
          company_token?: string
          field?: string
          id?: never
          new_value?: string | null
          observed_at?: string
          old_value?: string | null
          posting_id?: string
          source?: string
        }
        Relationships: []
      }
      job_board_layoff_partition: {
        Row: {
          arm: string
          cohort_from: string | null
          cohort_to: string | null
          computed_at: string | null
          employers_n: number | null
          events_30: number | null
          filings_read_at: string | null
          fills_30: number | null
          gate_share_30: number | null
          half_width_30: number | null
          insufficient_reason: string | null
          max_employer_share: number | null
          n_at_risk_30: number | null
          newest_filing_event_date: string | null
          relist_rate_30: number | null
          relists_30: number | null
          still_open_30: number | null
          still_open_30_hi: number | null
          still_open_30_lo: number | null
          sufficient_30: boolean
          sum_check_30: number | null
          taken_down_30: number | null
          warn_lag_n: number | null
          warn_lag_p50_days: number | null
        }
        ComputedFields: never
        Insert: {
          arm: string
          cohort_from?: string | null
          cohort_to?: string | null
          computed_at?: string | null
          employers_n?: number | null
          events_30?: number | null
          filings_read_at?: string | null
          fills_30?: number | null
          gate_share_30?: number | null
          half_width_30?: number | null
          insufficient_reason?: string | null
          max_employer_share?: number | null
          n_at_risk_30?: number | null
          newest_filing_event_date?: string | null
          relist_rate_30?: number | null
          relists_30?: number | null
          still_open_30?: number | null
          still_open_30_hi?: number | null
          still_open_30_lo?: number | null
          sufficient_30?: boolean
          sum_check_30?: number | null
          taken_down_30?: number | null
          warn_lag_n?: number | null
          warn_lag_p50_days?: number | null
        }
        Update: {
          arm?: string
          cohort_from?: string | null
          cohort_to?: string | null
          computed_at?: string | null
          employers_n?: number | null
          events_30?: number | null
          filings_read_at?: string | null
          fills_30?: number | null
          gate_share_30?: number | null
          half_width_30?: number | null
          insufficient_reason?: string | null
          max_employer_share?: number | null
          n_at_risk_30?: number | null
          newest_filing_event_date?: string | null
          relist_rate_30?: number | null
          relists_30?: number | null
          still_open_30?: number | null
          still_open_30_hi?: number | null
          still_open_30_lo?: number | null
          sufficient_30?: boolean
          sum_check_30?: number | null
          taken_down_30?: number | null
          warn_lag_n?: number | null
          warn_lag_p50_days?: number | null
        }
        Relationships: []
      }
      job_board_long_open: {
        Row: {
          agency: boolean
          apply_url: string | null
          company: string | null
          company_token: string
          country: string | null
          department: string | null
          description: string | null
          employment_type: string | null
          first_listed_at: string
          id: string
          location: string | null
          posted_at: string
          remote: boolean
          salary: string | null
          source: string
          title: string
          work_mode: string | null
        }
        ComputedFields: never
        Insert: {
          agency?: boolean
          apply_url?: string | null
          company?: string | null
          company_token: string
          country?: string | null
          department?: string | null
          description?: string | null
          employment_type?: string | null
          first_listed_at?: string
          id: string
          location?: string | null
          posted_at: string
          remote?: boolean
          salary?: string | null
          source: string
          title: string
          work_mode?: string | null
        }
        Update: {
          agency?: boolean
          apply_url?: string | null
          company?: string | null
          company_token?: string
          country?: string | null
          department?: string | null
          description?: string | null
          employment_type?: string | null
          first_listed_at?: string
          id?: string
          location?: string | null
          posted_at?: string
          remote?: boolean
          salary?: string | null
          source?: string
          title?: string
          work_mode?: string | null
        }
        Relationships: []
      }
      job_board_meta: {
        Row: {
          k: string
          updated_at: string
          v: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          k: string
          updated_at?: string
          v?: NonNullable<Json>
        }
        Update: {
          k?: string
          updated_at?: string
          v?: NonNullable<Json>
        }
        Relationships: []
      }
      job_board_pool_samples: {
        Row: {
          sampled_at: string
          serving: number
          total: number | null
        }
        ComputedFields: never
        Insert: {
          sampled_at?: string
          serving: number
          total?: number | null
        }
        Update: {
          sampled_at?: string
          serving?: number
          total?: number | null
        }
        Relationships: []
      }
      job_board_posting_reports: {
        Row: {
          at: string
          company_token: string
          id: number
          note: string
          posting_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          company_token?: string
          id?: never
          note?: string
          posting_id: string
          reason: string
        }
        Update: {
          at?: string
          company_token?: string
          id?: never
          note?: string
          posting_id?: string
          reason?: string
        }
        Relationships: []
      }
      job_board_postings: {
        Row: {
          agency: boolean
          apply_url: string
          category: string
          category_basis: string | null
          category_confidence: number | null
          category_key: string | null
          category_proposed: string | null
          category_proposed_at: string | null
          category_proposed_v: number | null
          closes_at: string | null
          company: string
          company_token: string
          country: string | null
          degree_req: string | null
          degree_req_line: string | null
          department: string | null
          description: string | null
          effective_posted: string | null
          employment_type: string | null
          experience_band: string | null
          first_posted_at: string | null
          first_seen: string
          hiring_paths: string[] | null
          id: string
          lap_epoch: number | null
          last_seen: string
          location: string
          min_years: number | null
          missing_since: string | null
          posted_at: string | null
          region_code: string | null
          remote: boolean
          req_key: string | null
          salary: string | null
          salary_currency: string | null
          salary_max_annual: number | null
          salary_min_annual: number | null
          salary_period: string | null
          salary_rank_usd: number | null
          search_tsv: unknown
          source: string
          title: string
          title_tsv: unknown
          who_may_apply: string | null
          work_mode: string | null
        }
        ComputedFields: never
        Insert: {
          agency?: boolean
          apply_url: string
          category?: string
          category_basis?: string | null
          category_confidence?: number | null
          category_key?: string | null
          category_proposed?: string | null
          category_proposed_at?: string | null
          category_proposed_v?: number | null
          closes_at?: string | null
          company: string
          company_token: string
          country?: string | null
          degree_req?: string | null
          degree_req_line?: string | null
          department?: string | null
          description?: string | null
          effective_posted?: never
          employment_type?: string | null
          experience_band?: string | null
          first_posted_at?: string | null
          first_seen?: string
          hiring_paths?: string[] | null
          id: string
          lap_epoch?: number | null
          last_seen?: string
          location?: string
          min_years?: number | null
          missing_since?: string | null
          posted_at?: string | null
          region_code?: string | null
          remote?: boolean
          req_key?: string | null
          salary?: string | null
          salary_currency?: string | null
          salary_max_annual?: number | null
          salary_min_annual?: number | null
          salary_period?: string | null
          salary_rank_usd?: never
          search_tsv?: never
          source: string
          title: string
          title_tsv?: never
          who_may_apply?: string | null
          work_mode?: string | null
        }
        Update: {
          agency?: boolean
          apply_url?: string
          category?: string
          category_basis?: string | null
          category_confidence?: number | null
          category_key?: string | null
          category_proposed?: string | null
          category_proposed_at?: string | null
          category_proposed_v?: number | null
          closes_at?: string | null
          company?: string
          company_token?: string
          country?: string | null
          degree_req?: string | null
          degree_req_line?: string | null
          department?: string | null
          description?: string | null
          effective_posted?: never
          employment_type?: string | null
          experience_band?: string | null
          first_posted_at?: string | null
          first_seen?: string
          hiring_paths?: string[] | null
          id?: string
          lap_epoch?: number | null
          last_seen?: string
          location?: string
          min_years?: number | null
          missing_since?: string | null
          posted_at?: string | null
          region_code?: string | null
          remote?: boolean
          req_key?: string | null
          salary?: string | null
          salary_currency?: string | null
          salary_max_annual?: number | null
          salary_min_annual?: number | null
          salary_period?: string | null
          salary_rank_usd?: never
          search_tsv?: never
          source?: string
          title?: string
          title_tsv?: never
          who_may_apply?: string | null
          work_mode?: string | null
        }
        Relationships: []
      }
      job_board_search_clicks: {
        Row: {
          at: string
          category: string | null
          company_token: string | null
          id: number
          kind: string
          position: number | null
          posting_id: string
          q: string
          salary_present: boolean | null
          search_id: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          category?: string | null
          company_token?: string | null
          id?: never
          kind?: string
          position?: number | null
          posting_id: string
          q?: string
          salary_present?: boolean | null
          search_id?: string | null
        }
        Update: {
          at?: string
          category?: string | null
          company_token?: string | null
          id?: never
          kind?: string
          position?: number | null
          posting_id?: string
          q?: string
          salary_present?: boolean | null
          search_id?: string | null
        }
        Relationships: []
      }
      job_board_search_events: {
        Row: {
          at: string
          caller: string | null
          filters: NonNullable<Json>
          id: number
          location: string
          offset_n: number
          q: string
          rescued: string | null
          results: number
          route: string
          search_id: string
          shown: Json | null
          took_ms: number | null
          total: number | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          caller?: string | null
          filters?: NonNullable<Json>
          id?: never
          location?: string
          offset_n?: number
          q?: string
          rescued?: string | null
          results?: number
          route?: string
          search_id: string
          shown?: Json | null
          took_ms?: number | null
          total?: number | null
        }
        Update: {
          at?: string
          caller?: string | null
          filters?: NonNullable<Json>
          id?: never
          location?: string
          offset_n?: number
          q?: string
          rescued?: string | null
          results?: number
          route?: string
          search_id?: string
          shown?: Json | null
          took_ms?: number | null
          total?: number | null
        }
        Relationships: []
      }
      job_board_search_misses: {
        Row: {
          at: string
          filters: NonNullable<Json>
          id: number
          location: string
          q: string
          src: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          filters?: NonNullable<Json>
          id?: never
          location?: string
          q?: string
          src?: string
        }
        Update: {
          at?: string
          filters?: NonNullable<Json>
          id?: never
          location?: string
          q?: string
          src?: string
        }
        Relationships: []
      }
      job_board_search_rollup: {
        Row: {
          caller: string
          clicked_searches: number
          day: string
          distinct_queries: number
          p50_took_ms: number | null
          p90_took_ms: number | null
          paged_requests: number
          rescued: number
          rolled_at: string
          route: string
          searches: number
          zero_results: number
        }
        ComputedFields: never
        Insert: {
          caller: string
          clicked_searches?: number
          day: string
          distinct_queries?: number
          p50_took_ms?: number | null
          p90_took_ms?: number | null
          paged_requests?: number
          rescued?: number
          rolled_at?: string
          route: string
          searches?: number
          zero_results?: number
        }
        Update: {
          caller?: string
          clicked_searches?: number
          day?: string
          distinct_queries?: number
          p50_took_ms?: number | null
          p90_took_ms?: number | null
          paged_requests?: number
          rescued?: number
          rolled_at?: string
          route?: string
          searches?: number
          zero_results?: number
        }
        Relationships: []
      }
      job_board_stats_rollup: {
        Row: {
          computed_at: string
          k: string
          v: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          k: string
          v: NonNullable<Json>
        }
        Update: {
          computed_at?: string
          k?: string
          v?: NonNullable<Json>
        }
        Relationships: []
      }
      job_board_verifications: {
        Row: {
          company_token: string
          feed_total: number | null
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          feed_total?: number | null
          verified_at?: string
        }
        Update: {
          company_token?: string
          feed_total?: number | null
          verified_at?: string
        }
        Relationships: []
      }
      layoff_board_names: {
        Row: {
          company_token: string
          display_name: string
          display_norm: string
          mirrored_at: string
          vendor: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          display_name: string
          display_norm: string
          mirrored_at: string
          vendor: string
        }
        Update: {
          company_token?: string
          display_name?: string
          display_norm?: string
          mirrored_at?: string
          vendor?: string
        }
        Relationships: []
      }
      layoff_employer_aliases: {
        Row: {
          alias_id: number
          alias_norm: string | null
          cik: number | null
          company_token: string
          decided_at: string
          decided_by: string
          decision: string
          evidence: string
          relation: string
          state_scope: string[] | null
        }
        ComputedFields: never
        Insert: {
          alias_id?: never
          alias_norm?: string | null
          cik?: number | null
          company_token: string
          decided_at?: string
          decided_by: string
          decision: string
          evidence: string
          relation: string
          state_scope?: string[] | null
        }
        Update: {
          alias_id?: never
          alias_norm?: string | null
          cik?: number | null
          company_token?: string
          decided_at?: string
          decided_by?: string
          decision?: string
          evidence?: string
          relation?: string
          state_scope?: string[] | null
        }
        Relationships: []
      }
      layoff_feed_health: {
        Row: {
          etag: string | null
          extract_failed: boolean | null
          feed: string
          last_attempt_at: string | null
          last_ok_at: string | null
          latest_public_date: string | null
          note: string | null
          rows_last_run: number | null
          stale: boolean
          state: string
        }
        ComputedFields: never
        Insert: {
          etag?: string | null
          extract_failed?: boolean | null
          feed: string
          last_attempt_at?: string | null
          last_ok_at?: string | null
          latest_public_date?: string | null
          note?: string | null
          rows_last_run?: number | null
          stale?: boolean
          state?: string
        }
        Update: {
          etag?: string | null
          extract_failed?: boolean | null
          feed?: string
          last_attempt_at?: string | null
          last_ok_at?: string | null
          latest_public_date?: string | null
          note?: string | null
          rows_last_run?: number | null
          stale?: boolean
          state?: string
        }
        Relationships: []
      }
      layoff_filing_rollup: {
        Row: {
          amendment_n: number | null
          filings: number
          month: string
          non_workforce_n: number | null
          rescinded_n: number | null
          rolled_at: string
          source: string
          state: string
          superseded_n: number | null
          workers_sum: number | null
        }
        ComputedFields: never
        Insert: {
          amendment_n?: number | null
          filings?: number
          month: string
          non_workforce_n?: number | null
          rescinded_n?: number | null
          rolled_at?: string
          source: string
          state?: string
          superseded_n?: number | null
          workers_sum?: number | null
        }
        Update: {
          amendment_n?: number | null
          filings?: number
          month?: string
          non_workforce_n?: number | null
          rescinded_n?: number | null
          rolled_at?: string
          source?: string
          state?: string
          superseded_n?: number | null
          workers_sum?: number | null
        }
        Relationships: []
      }
      layoff_filings: {
        Row: {
          adsh: string | null
          amend_unresolved: boolean
          amends_adsh: string | null
          bln_hash_id: string | null
          cik: number | null
          effective_date: string | null
          effective_raw: string | null
          event_basis: string
          event_date: string
          event_type: string | null
          excerpt: string | null
          feed: string | null
          filer_norm: string
          filer_raw: string
          filing_id: string
          first_seen_at: string
          form: string | null
          headcount: number | null
          headcount_basis: string | null
          is_temporary: boolean | null
          is_workforce_event: boolean | null
          last_seen_at: string
          notice_pdf_url: string | null
          parse_confidence: number | null
          parser_version: string | null
          pct: number | null
          public_basis: string
          public_date: string
          section_text: string | null
          site_city: string | null
          site_county: string | null
          site_raw: string | null
          source: string
          source_name: string
          source_read_at: string
          source_url: string
          state: string | null
          status: string
          supersedes_id: string | null
          timing_text: string | null
          workers: number | null
        }
        ComputedFields: never
        Insert: {
          adsh?: string | null
          amend_unresolved?: boolean
          amends_adsh?: string | null
          bln_hash_id?: string | null
          cik?: number | null
          effective_date?: string | null
          effective_raw?: string | null
          event_basis: string
          event_date: string
          event_type?: string | null
          excerpt?: string | null
          feed?: string | null
          filer_norm: string
          filer_raw: string
          filing_id: string
          first_seen_at?: string
          form?: string | null
          headcount?: number | null
          headcount_basis?: string | null
          is_temporary?: boolean | null
          is_workforce_event?: boolean | null
          last_seen_at?: string
          notice_pdf_url?: string | null
          parse_confidence?: number | null
          parser_version?: string | null
          pct?: number | null
          public_basis: string
          public_date: string
          section_text?: string | null
          site_city?: string | null
          site_county?: string | null
          site_raw?: string | null
          source: string
          source_name: string
          source_read_at: string
          source_url: string
          state?: string | null
          status?: string
          supersedes_id?: string | null
          timing_text?: string | null
          workers?: number | null
        }
        Update: {
          adsh?: string | null
          amend_unresolved?: boolean
          amends_adsh?: string | null
          bln_hash_id?: string | null
          cik?: number | null
          effective_date?: string | null
          effective_raw?: string | null
          event_basis?: string
          event_date?: string
          event_type?: string | null
          excerpt?: string | null
          feed?: string | null
          filer_norm?: string
          filer_raw?: string
          filing_id?: string
          first_seen_at?: string
          form?: string | null
          headcount?: number | null
          headcount_basis?: string | null
          is_temporary?: boolean | null
          is_workforce_event?: boolean | null
          last_seen_at?: string
          notice_pdf_url?: string | null
          parse_confidence?: number | null
          parser_version?: string | null
          pct?: number | null
          public_basis?: string
          public_date?: string
          section_text?: string | null
          site_city?: string | null
          site_county?: string | null
          site_raw?: string | null
          source?: string
          source_name?: string
          source_read_at?: string
          source_url?: string
          state?: string | null
          status?: string
          supersedes_id?: string | null
          timing_text?: string | null
          workers?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "layoff_filings_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "layoff_filings"
            referencedColumns: ["filing_id"]
          },
        ]
      }
      layoff_matches: {
        Row: {
          alias_id: number | null
          company_token: string
          filing_id: string
          matched_at: string
          matched_norm: string
          matched_via: string
          relation: string
        }
        ComputedFields: never
        Insert: {
          alias_id?: number | null
          company_token: string
          filing_id: string
          matched_at?: string
          matched_norm: string
          matched_via: string
          relation: string
        }
        Update: {
          alias_id?: number | null
          company_token?: string
          filing_id?: string
          matched_at?: string
          matched_norm?: string
          matched_via?: string
          relation?: string
        }
        Relationships: [
          {
            foreignKeyName: "layoff_matches_alias_id_fkey"
            columns: ["alias_id"]
            isOneToOne: false
            referencedRelation: "layoff_employer_aliases"
            referencedColumns: ["alias_id"]
          },
          {
            foreignKeyName: "layoff_matches_filing_id_fkey"
            columns: ["filing_id"]
            isOneToOne: false
            referencedRelation: "layoff_filings"
            referencedColumns: ["filing_id"]
          },
        ]
      }
      layoff_read_log: {
        Row: {
          fetched: number | null
          id: number
          kept: number | null
          kind: string
          ms: number | null
          new_rows: number | null
          note: string | null
          ok: boolean
          read_at: string
        }
        ComputedFields: never
        Insert: {
          fetched?: number | null
          id?: never
          kept?: number | null
          kind: string
          ms?: number | null
          new_rows?: number | null
          note?: string | null
          ok: boolean
          read_at?: string
        }
        Update: {
          fetched?: number | null
          id?: never
          kept?: number | null
          kind?: string
          ms?: number | null
          new_rows?: number | null
          note?: string | null
          ok?: boolean
          read_at?: string
        }
        Relationships: []
      }
      lca_refused_tokens: {
        Row: {
          company_token: string
          evidence: string
          refused_at: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          evidence: string
          refused_at?: string
        }
        Update: {
          company_token?: string
          evidence?: string
          refused_at?: string
        }
        Relationships: []
      }
      lifecycle_reads: {
        Row: {
          day: string
          job_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          job_id: string
          user_id: string
        }
        Update: {
          day?: string
          job_id?: string
          user_id?: string
        }
        Relationships: []
      }
      mail_door_counts: {
        Row: {
          bucket: string
          door: string
          hits: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          door: string
          hits?: number
          window_start?: string
        }
        Update: {
          bucket?: string
          door?: string
          hits?: number
          window_start?: string
        }
        Relationships: []
      }
      mailbox_proof_settings: {
        Row: {
          confirmation_required_since: string | null
          id: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confirmation_required_since?: string | null
          id?: boolean
          updated_at?: string
        }
        Update: {
          confirmation_required_since?: string | null
          id?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      market_pulse_subscribers: {
        Row: {
          confirm_net: string | null
          confirm_sends: number
          confirm_sent_at: string | null
          confirm_token_hash: string | null
          confirm_window_start: string | null
          confirmed_at: string | null
          email: string
          industry: string
          last_score: number | null
          last_sent_at: string | null
          locale: string | null
          subscribed_at: string
          unsubscribed_at: string | null
        }
        ComputedFields: never
        Insert: {
          confirm_net?: string | null
          confirm_sends?: number
          confirm_sent_at?: string | null
          confirm_token_hash?: string | null
          confirm_window_start?: string | null
          confirmed_at?: string | null
          email: string
          industry?: string
          last_score?: number | null
          last_sent_at?: string | null
          locale?: string | null
          subscribed_at?: string
          unsubscribed_at?: string | null
        }
        Update: {
          confirm_net?: string | null
          confirm_sends?: number
          confirm_sent_at?: string | null
          confirm_token_hash?: string | null
          confirm_window_start?: string | null
          confirmed_at?: string | null
          email?: string
          industry?: string
          last_score?: number | null
          last_sent_at?: string | null
          locale?: string | null
          subscribed_at?: string
          unsubscribed_at?: string | null
        }
        Relationships: []
      }
      mcp_allowance_alerts: {
        Row: {
          at: string
          cap: number
          day: string
          share: string
          used: number
        }
        ComputedFields: never
        Insert: {
          at?: string
          cap: number
          day: string
          share: string
          used: number
        }
        Update: {
          at?: string
          cap?: number
          day?: string
          share?: string
          used?: number
        }
        Relationships: []
      }
      mcp_anon_rate: {
        Row: {
          bucket: string
          calls: number
          cap: number | null
          day: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          calls?: number
          cap?: number | null
          day: string
        }
        Update: {
          bucket?: string
          calls?: number
          cap?: number | null
          day?: string
        }
        Relationships: []
      }
      mcp_calls_daily: {
        Row: {
          calls: number
          day: string
          host: string
          outcome: string
          surface: string
          tool: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          day: string
          host: string
          outcome: string
          surface: string
          tool: string
        }
        Update: {
          calls?: number
          day?: string
          host?: string
          outcome?: string
          surface?: string
          tool?: string
        }
        Relationships: []
      }
      oflc_lca_wages: {
        Row: {
          company_token: string
          coverage_from: string | null
          coverage_to: string | null
          filings_n: number
          fiscal_quarter: string
          loaded_at: string
          published_on: string
          soc_code: string
          soc_title: string | null
          source_file: string
          source_url: string
          wage_high_annual: number
          wage_low_annual: number
          wage_median_annual: number
          worksite_state: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          coverage_from?: string | null
          coverage_to?: string | null
          filings_n: number
          fiscal_quarter: string
          loaded_at?: string
          published_on: string
          soc_code: string
          soc_title?: string | null
          source_file: string
          source_url: string
          wage_high_annual: number
          wage_low_annual: number
          wage_median_annual: number
          worksite_state: string
        }
        Update: {
          company_token?: string
          coverage_from?: string | null
          coverage_to?: string | null
          filings_n?: number
          fiscal_quarter?: string
          loaded_at?: string
          published_on?: string
          soc_code?: string
          soc_title?: string | null
          source_file?: string
          source_url?: string
          wage_high_annual?: number
          wage_low_annual?: number
          wage_median_annual?: number
          worksite_state?: string
        }
        Relationships: []
      }
      oflc_lca_wages_stage: {
        Row: {
          company_token: string
          coverage_from: string | null
          coverage_to: string | null
          filings_n: number
          fiscal_quarter: string
          published_on: string
          run_started_at: string
          soc_code: string
          soc_title: string | null
          source_file: string
          source_url: string
          staged_at: string
          wage_high_annual: number
          wage_low_annual: number
          wage_median_annual: number
          worksite_state: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          coverage_from?: string | null
          coverage_to?: string | null
          filings_n: number
          fiscal_quarter: string
          published_on: string
          run_started_at: string
          soc_code: string
          soc_title?: string | null
          source_file: string
          source_url: string
          staged_at?: string
          wage_high_annual: number
          wage_low_annual: number
          wage_median_annual: number
          worksite_state: string
        }
        Update: {
          company_token?: string
          coverage_from?: string | null
          coverage_to?: string | null
          filings_n?: number
          fiscal_quarter?: string
          published_on?: string
          run_started_at?: string
          soc_code?: string
          soc_title?: string | null
          source_file?: string
          source_url?: string
          staged_at?: string
          wage_high_annual?: number
          wage_low_annual?: number
          wage_median_annual?: number
          worksite_state?: string
        }
        Relationships: []
      }
      parse_failures: {
        Row: {
          created_at: string
          error_code: string | null
          error_message: string | null
          file_size_bytes: number | null
          file_type: string
          id: string
          metadata: Json | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          file_size_bytes?: number | null
          file_type: string
          id?: string
          metadata?: Json | null
          visitor_id?: string | null
        }
        Update: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          file_size_bytes?: number | null
          file_type?: string
          id?: string
          metadata?: Json | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      payment_failures: {
        Row: {
          amount: number
          created_at: string
          currency: string
          customer_email: string | null
          failure_code: string | null
          failure_message: string | null
          id: string
          metadata: Json | null
          payment_intent_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          customer_email?: string | null
          failure_code?: string | null
          failure_message?: string | null
          id?: string
          metadata?: Json | null
          payment_intent_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          customer_email?: string | null
          failure_code?: string | null
          failure_message?: string | null
          id?: string
          metadata?: Json | null
          payment_intent_id?: string
        }
        Relationships: []
      }
      payment_revocations: {
        Row: {
          applications_stopped: number
          claim_revoked: boolean
          created_at: string
          credits_clawed: number
          email: string | null
          grants_revoked: number
          paid_at: string | null
          pass_closed: boolean
          payment_intent_id: string
          product_type: string | null
          reason: string
          stripe_event_id: string | null
          stripe_session_id: string | null
          subscription_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          applications_stopped?: number
          claim_revoked?: boolean
          created_at?: string
          credits_clawed?: number
          email?: string | null
          grants_revoked?: number
          paid_at?: string | null
          pass_closed?: boolean
          payment_intent_id: string
          product_type?: string | null
          reason: string
          stripe_event_id?: string | null
          stripe_session_id?: string | null
          subscription_id?: string | null
          user_id?: string | null
        }
        Update: {
          applications_stopped?: number
          claim_revoked?: boolean
          created_at?: string
          credits_clawed?: number
          email?: string | null
          grants_revoked?: number
          paid_at?: string | null
          pass_closed?: boolean
          payment_intent_id?: string
          product_type?: string | null
          reason?: string
          stripe_event_id?: string | null
          stripe_session_id?: string | null
          subscription_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      perk_legal_baselines: {
        Row: {
          also_applies_in: string | null
          also_source_url: string | null
          also_statute: string | null
          applies_in: string | null
          country: string
          minimum: string
          minimum_days: number | null
          minimum_days_plus_holidays: number | null
          note: string
          perk: string
          read_on: string
          source_url: string
          statute: string
        }
        ComputedFields: never
        Insert: {
          also_applies_in?: string | null
          also_source_url?: string | null
          also_statute?: string | null
          applies_in?: string | null
          country: string
          minimum: string
          minimum_days?: number | null
          minimum_days_plus_holidays?: number | null
          note: string
          perk: string
          read_on: string
          source_url: string
          statute: string
        }
        Update: {
          also_applies_in?: string | null
          also_source_url?: string | null
          also_statute?: string | null
          applies_in?: string | null
          country?: string
          minimum?: string
          minimum_days?: number | null
          minimum_days_plus_holidays?: number | null
          note?: string
          perk?: string
          read_on?: string
          source_url?: string
          statute?: string
        }
        Relationships: []
      }
      pro_auto_renew_consents: {
        Row: {
          consented_at: string
          created_at: string
          price_cents: number
          renewal_interval: string
          renewal_terms_version: string
          stripe_session_id: string
          terms_version: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          consented_at: string
          created_at?: string
          price_cents: number
          renewal_interval?: string
          renewal_terms_version: string
          stripe_session_id: string
          terms_version?: string | null
          user_id?: string | null
        }
        Update: {
          consented_at?: string
          created_at?: string
          price_cents?: number
          renewal_interval?: string
          renewal_terms_version?: string
          stripe_session_id?: string
          terms_version?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      pro_grants: {
        Row: {
          consumed_at: string | null
          created_at: string
          credits: number | null
          email: string
          funded_tier: string | null
          id: string
          job_company: string | null
          job_title: string | null
          language: string | null
          product_id: string
          product_name: string | null
          product_type: string | null
          redeem_until: string | null
          resume_session_id: string | null
          revoked_at: string | null
          target_roles: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          credits?: number | null
          email: string
          funded_tier?: string | null
          id?: string
          job_company?: string | null
          job_title?: string | null
          language?: string | null
          product_id: string
          product_name?: string | null
          product_type?: string | null
          redeem_until?: string | null
          resume_session_id?: string | null
          revoked_at?: string | null
          target_roles?: string | null
          user_id?: string | null
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          credits?: number | null
          email?: string
          funded_tier?: string | null
          id?: string
          job_company?: string | null
          job_title?: string | null
          language?: string | null
          product_id?: string
          product_name?: string | null
          product_type?: string | null
          redeem_until?: string | null
          resume_session_id?: string | null
          revoked_at?: string | null
          target_roles?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      pro_subscribers: {
        Row: {
          cancel_at_period_end: boolean
          current_period_end: string | null
          email: string
          status: string
          stripe_customer_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          email: string
          status?: string
          stripe_customer_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          email?: string
          status?: string
          stripe_customer_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      product_deliveries: {
        Row: {
          ai_model_used: string | null
          ai_parse_error: string | null
          ai_response_valid: boolean | null
          amount_cents: number | null
          content_generation_completed_at: string | null
          content_generation_started_at: string | null
          created_at: string
          customer_email: string | null
          email_delivered_at: string | null
          email_error: string | null
          email_sent_at: string | null
          email_success: boolean | null
          generation_duration_ms: number | null
          generation_error: string | null
          generation_success: boolean | null
          id: string
          last_retry_error: string | null
          lease_token: string | null
          lease_until: string | null
          max_retries: number
          metadata: Json | null
          next_retry_at: string | null
          notice_given_up: string | null
          notice_owed: string | null
          notice_tried_at: string | null
          notice_tries: number
          payment_completed_at: string | null
          product_name: string | null
          product_type: string
          retry_count: number
          status: string
          stripe_session_id: string
          transient_failures: number
        }
        ComputedFields: never
        Insert: {
          ai_model_used?: string | null
          ai_parse_error?: string | null
          ai_response_valid?: boolean | null
          amount_cents?: number | null
          content_generation_completed_at?: string | null
          content_generation_started_at?: string | null
          created_at?: string
          customer_email?: string | null
          email_delivered_at?: string | null
          email_error?: string | null
          email_sent_at?: string | null
          email_success?: boolean | null
          generation_duration_ms?: number | null
          generation_error?: string | null
          generation_success?: boolean | null
          id?: string
          last_retry_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          max_retries?: number
          metadata?: Json | null
          next_retry_at?: string | null
          notice_given_up?: string | null
          notice_owed?: string | null
          notice_tried_at?: string | null
          notice_tries?: number
          payment_completed_at?: string | null
          product_name?: string | null
          product_type: string
          retry_count?: number
          status?: string
          stripe_session_id: string
          transient_failures?: number
        }
        Update: {
          ai_model_used?: string | null
          ai_parse_error?: string | null
          ai_response_valid?: boolean | null
          amount_cents?: number | null
          content_generation_completed_at?: string | null
          content_generation_started_at?: string | null
          created_at?: string
          customer_email?: string | null
          email_delivered_at?: string | null
          email_error?: string | null
          email_sent_at?: string | null
          email_success?: boolean | null
          generation_duration_ms?: number | null
          generation_error?: string | null
          generation_success?: boolean | null
          id?: string
          last_retry_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          max_retries?: number
          metadata?: Json | null
          next_retry_at?: string | null
          notice_given_up?: string | null
          notice_owed?: string | null
          notice_tried_at?: string | null
          notice_tries?: number
          payment_completed_at?: string | null
          product_name?: string | null
          product_type?: string
          retry_count?: number
          status?: string
          stripe_session_id?: string
          transient_failures?: number
        }
        Relationships: []
      }
      purchased_content: {
        Row: {
          created_at: string
          customer_email: string
          expires_at: string | null
          generated_content: Json | null
          id: string
          product_name: string | null
          product_type: string
          stripe_session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_email: string
          expires_at?: string | null
          generated_content?: Json | null
          id?: string
          product_name?: string | null
          product_type: string
          stripe_session_id: string
        }
        Update: {
          created_at?: string
          customer_email?: string
          expires_at?: string | null
          generated_content?: Json | null
          id?: string
          product_name?: string | null
          product_type?: string
          stripe_session_id?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          function_name: string
          ip_address: string
          request_count: number | null
          window_start: string | null
        }
        ComputedFields: never
        Insert: {
          function_name: string
          ip_address: string
          request_count?: number | null
          window_start?: string | null
        }
        Update: {
          function_name?: string
          ip_address?: string
          request_count?: number | null
          window_start?: string | null
        }
        Relationships: []
      }
      rb_projects: {
        Row: {
          budget_bonus: boolean
          budget_currency: string
          budget_max: number
          budget_min: number
          budget_note: string | null
          budget_period: string
          city: string | null
          country: string | null
          description: string
          display_name: string
          domain: string | null
          duration: string
          expires_at: string
          first_posted_at: string
          hours_per_week: number | null
          id: string
          key: string
          posted_at: string
          poster_kind: string
          profile_url: string | null
          renewals: number
          respond_by: string
          respond_url: string | null
          skills: string[]
          start_date: string | null
          timezone_overlap: string | null
          title: string
          token: string
          updated_at: string
          work_kind: string
          work_mode: string
          work_type: string
        }
        ComputedFields: never
        Insert: {
          budget_bonus?: boolean
          budget_currency: string
          budget_max: number
          budget_min: number
          budget_note?: string | null
          budget_period: string
          city?: string | null
          country?: string | null
          description: string
          display_name: string
          domain?: string | null
          duration: string
          expires_at: string
          first_posted_at: string
          hours_per_week?: number | null
          id: string
          key: string
          posted_at: string
          poster_kind: string
          profile_url?: string | null
          renewals?: number
          respond_by: string
          respond_url?: string | null
          skills: string[]
          start_date?: string | null
          timezone_overlap?: string | null
          title: string
          token: string
          updated_at?: string
          work_kind: string
          work_mode: string
          work_type: string
        }
        Update: {
          budget_bonus?: boolean
          budget_currency?: string
          budget_max?: number
          budget_min?: number
          budget_note?: string | null
          budget_period?: string
          city?: string | null
          country?: string | null
          description?: string
          display_name?: string
          domain?: string | null
          duration?: string
          expires_at?: string
          first_posted_at?: string
          hours_per_week?: number | null
          id?: string
          key?: string
          posted_at?: string
          poster_kind?: string
          profile_url?: string | null
          renewals?: number
          respond_by?: string
          respond_url?: string | null
          skills?: string[]
          start_date?: string | null
          timezone_overlap?: string | null
          title?: string
          token?: string
          updated_at?: string
          work_kind?: string
          work_mode?: string
          work_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "rb_projects_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "self_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      resume_analyses: {
        Row: {
          analysis_result: NonNullable<Json>
          created_at: string
          expires_at: string | null
          id: string
          resume_text: string | null
          share_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_result: NonNullable<Json>
          created_at?: string
          expires_at?: string | null
          id?: string
          resume_text?: string | null
          share_id?: string
        }
        Update: {
          analysis_result?: NonNullable<Json>
          created_at?: string
          expires_at?: string | null
          id?: string
          resume_text?: string | null
          share_id?: string
        }
        Relationships: []
      }
      scan_credit_session_grants: {
        Row: {
          claimed_by: string | null
          created_at: string
          credits_bought: number
          credits_used: number
          email: string
          product_type: string
          session_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claimed_by?: string | null
          created_at?: string
          credits_bought: number
          credits_used?: number
          email: string
          product_type?: string
          session_hash: string
          updated_at?: string
        }
        Update: {
          claimed_by?: string | null
          created_at?: string
          credits_bought?: number
          credits_used?: number
          email?: string
          product_type?: string
          session_hash?: string
          updated_at?: string
        }
        Relationships: []
      }
      scan_feedback: {
        Row: {
          ats_score: number | null
          created_at: string
          feedback_text: string | null
          had_job_description: boolean | null
          id: string
          industry: string | null
          rating: boolean
          resume_word_count: number | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          ats_score?: number | null
          created_at?: string
          feedback_text?: string | null
          had_job_description?: boolean | null
          id?: string
          industry?: string | null
          rating: boolean
          resume_word_count?: number | null
          visitor_id?: string | null
        }
        Update: {
          ats_score?: number | null
          created_at?: string
          feedback_text?: string | null
          had_job_description?: boolean | null
          id?: string
          industry?: string | null
          rating?: boolean
          resume_word_count?: number | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      scan_industry_pins: {
        Row: {
          confidence: string
          created_at: string
          industry: string
          resume_hash: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confidence?: string
          created_at?: string
          industry: string
          resume_hash: string
          source?: string
          updated_at?: string
        }
        Update: {
          confidence?: string
          created_at?: string
          industry?: string
          resume_hash?: string
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      scan_metrics: {
        Row: {
          ai_model: string | null
          cache_hit: boolean | null
          created_at: string
          duration_ms: number | null
          error_code: string | null
          error_message: string | null
          id: string
          input_length: number | null
          ip_country: string | null
          metadata: Json | null
          output_valid: boolean | null
          response_score: number | null
          scan_type: string
          status: string
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          ai_model?: string | null
          cache_hit?: boolean | null
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          error_message?: string | null
          id?: string
          input_length?: number | null
          ip_country?: string | null
          metadata?: Json | null
          output_valid?: boolean | null
          response_score?: number | null
          scan_type?: string
          status: string
          visitor_id?: string | null
        }
        Update: {
          ai_model?: string | null
          cache_hit?: boolean | null
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          error_message?: string | null
          id?: string
          input_length?: number | null
          ip_country?: string | null
          metadata?: Json | null
          output_valid?: boolean | null
          response_score?: number | null
          scan_type?: string
          status?: string
          visitor_id?: string | null
        }
        Relationships: []
      }
      scan_outcomes: {
        Row: {
          created_at: string
          id: string
          ip_hash: string
          outcome: string
          report_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ip_hash: string
          outcome: string
          report_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ip_hash?: string
          outcome?: string
          report_id?: string
        }
        Relationships: []
      }
      scan_report_cache: {
        Row: {
          cache_key: string
          created_at: string
          engine_version: string | null
          report: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          engine_version?: string | null
          report: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          created_at?: string
          engine_version?: string | null
          report?: NonNullable<Json>
        }
        Relationships: []
      }
      scan_slots: {
        Row: {
          id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          started_at?: string
        }
        Update: {
          id?: string
          started_at?: string
        }
        Relationships: []
      }
      search_digest_sent: {
        Row: {
          posting_id: string
          search_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          posting_id: string
          search_id: string
          sent_at?: string
        }
        Update: {
          posting_id?: string
          search_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "search_digest_sent_search_id_fkey"
            columns: ["search_id"]
            isOneToOne: false
            referencedRelation: "user_job_searches"
            referencedColumns: ["id"]
          },
        ]
      }
      self_post_domains: {
        Row: {
          anonymised_at: string | null
          code_expires_at: string | null
          code_hash: string | null
          code_tries: number
          created_at: string
          domain: string
          id: string
          last_sent_at: string | null
          requested_display_name: string | null
          requested_is_agency: boolean | null
          status: string
          updated_at: string
          user_id: string
          verified_at: string | null
          verified_by: string | null
          work_email: string | null
        }
        ComputedFields: never
        Insert: {
          anonymised_at?: string | null
          code_expires_at?: string | null
          code_hash?: string | null
          code_tries?: number
          created_at?: string
          domain: string
          id?: string
          last_sent_at?: string | null
          requested_display_name?: string | null
          requested_is_agency?: boolean | null
          status?: string
          updated_at?: string
          user_id: string
          verified_at?: string | null
          verified_by?: string | null
          work_email?: string | null
        }
        Update: {
          anonymised_at?: string | null
          code_expires_at?: string | null
          code_hash?: string | null
          code_tries?: number
          created_at?: string
          domain?: string
          id?: string
          last_sent_at?: string | null
          requested_display_name?: string | null
          requested_is_agency?: boolean | null
          status?: string
          updated_at?: string
          user_id?: string
          verified_at?: string | null
          verified_by?: string | null
          work_email?: string | null
        }
        Relationships: []
      }
      self_post_employers: {
        Row: {
          agency_basis: string
          banned_reason: string | null
          carried_tokens: string[]
          created_at: string
          display_name: string
          domain: string
          is_agency: boolean
          mx_ok: boolean | null
          proposed_display_name: string | null
          rdap_checked_at: string | null
          rdap_created: string | null
          status: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agency_basis?: string
          banned_reason?: string | null
          carried_tokens?: string[]
          created_at?: string
          display_name: string
          domain: string
          is_agency: boolean
          mx_ok?: boolean | null
          proposed_display_name?: string | null
          rdap_checked_at?: string | null
          rdap_created?: string | null
          status?: string
          token: string
          updated_at?: string
        }
        Update: {
          agency_basis?: string
          banned_reason?: string | null
          carried_tokens?: string[]
          created_at?: string
          display_name?: string
          domain?: string
          is_agency?: boolean
          mx_ok?: boolean | null
          proposed_display_name?: string | null
          rdap_checked_at?: string | null
          rdap_created?: string | null
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      self_post_events: {
        Row: {
          action: string
          actor: string
          created_at: string
          domain: string | null
          from_status: string | null
          id: number
          note: string | null
          owner_key_fp: string | null
          post_id: string | null
          reason_code: string | null
          to_status: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          created_at?: string
          domain?: string | null
          from_status?: string | null
          id?: never
          note?: string | null
          owner_key_fp?: string | null
          post_id?: string | null
          reason_code?: string | null
          to_status?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          actor?: string
          created_at?: string
          domain?: string | null
          from_status?: string | null
          id?: never
          note?: string | null
          owner_key_fp?: string | null
          post_id?: string | null
          reason_code?: string | null
          to_status?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      self_post_posters: {
        Row: {
          anonymised_at: string | null
          created_at: string
          individual_email_proven_at: string | null
          individual_name: string | null
          individual_profile_url: string | null
          individual_token: string | null
          locale: string | null
          status: string
          suspended_reason: string | null
          terms_accepted_at: string
          terms_version: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anonymised_at?: string | null
          created_at?: string
          individual_email_proven_at?: string | null
          individual_name?: string | null
          individual_profile_url?: string | null
          individual_token?: string | null
          locale?: string | null
          status?: string
          suspended_reason?: string | null
          terms_accepted_at: string
          terms_version: string
          updated_at?: string
          user_id: string
        }
        Update: {
          anonymised_at?: string | null
          created_at?: string
          individual_email_proven_at?: string | null
          individual_name?: string | null
          individual_profile_url?: string | null
          individual_token?: string | null
          locale?: string | null
          status?: string
          suspended_reason?: string | null
          terms_accepted_at?: string
          terms_version?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      self_post_reports: {
        Row: {
          anonymised_at: string | null
          created_at: string
          details: string | null
          handled_at: string | null
          id: string
          post_id: string
          reason: string
          reporter_email: string | null
          reporter_email_proven_at: string | null
          reporter_network: string
          reporter_user_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          anonymised_at?: string | null
          created_at?: string
          details?: string | null
          handled_at?: string | null
          id?: string
          post_id: string
          reason: string
          reporter_email?: string | null
          reporter_email_proven_at?: string | null
          reporter_network: string
          reporter_user_id?: string | null
          status?: string
        }
        Update: {
          anonymised_at?: string | null
          created_at?: string
          details?: string | null
          handled_at?: string | null
          id?: string
          post_id?: string
          reason?: string
          reporter_email?: string | null
          reporter_email_proven_at?: string | null
          reporter_network?: string
          reporter_user_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "self_post_reports_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "self_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      self_post_revisions: {
        Row: {
          anonymised_at: string | null
          apply_final_host: string | null
          checks: NonNullable<Json>
          checks_version: number | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          decision_reason: string | null
          fields: NonNullable<Json>
          kind: string
          outcome: string
          pay_currency: string | null
          pay_max: number | null
          pay_min: number | null
          pay_period: string | null
          post_id: string
          rev: number
          review_note: string | null
          submitted_as: string | null
          submitted_by: string | null
        }
        ComputedFields: never
        Insert: {
          anonymised_at?: string | null
          apply_final_host?: string | null
          checks?: NonNullable<Json>
          checks_version?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          decision_reason?: string | null
          fields: NonNullable<Json>
          kind: string
          outcome: string
          pay_currency?: string | null
          pay_max?: number | null
          pay_min?: number | null
          pay_period?: string | null
          post_id: string
          rev: number
          review_note?: string | null
          submitted_as?: string | null
          submitted_by?: string | null
        }
        Update: {
          anonymised_at?: string | null
          apply_final_host?: string | null
          checks?: NonNullable<Json>
          checks_version?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          decision_reason?: string | null
          fields?: NonNullable<Json>
          kind?: string
          outcome?: string
          pay_currency?: string | null
          pay_max?: number | null
          pay_min?: number | null
          pay_period?: string | null
          post_id?: string
          rev?: number
          review_note?: string | null
          submitted_as?: string | null
          submitted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "self_post_revisions_of_a_post_of_its_kind"
            columns: ["post_id", "kind"]
            isOneToOne: false
            referencedRelation: "self_posts"
            referencedColumns: ["id", "kind"]
          },
        ]
      }
      self_post_rules: {
        Row: {
          added_at: string
          added_by: string | null
          effect: string
          id: string
          kind: string
          locale: string | null
          note: string | null
          removed_at: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          effect: string
          id?: string
          kind: string
          locale?: string | null
          note?: string | null
          removed_at?: string | null
          value: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          effect?: string
          id?: string
          kind?: string
          locale?: string | null
          note?: string | null
          removed_at?: string | null
          value?: string
        }
        Relationships: []
      }
      self_posts: {
        Row: {
          author_user_id: string
          close_reason: string | null
          closed_at: string | null
          created_at: string
          created_network: string | null
          domain: string | null
          draft: NonNullable<Json>
          expires_at: string | null
          first_posted_at: string | null
          first_seen: string | null
          id: string
          key: string
          kind: string
          live_rev: number | null
          locale: string | null
          pending_rev: number | null
          placement: string
          posted_at: string | null
          poster_kind: string
          removed_reason: string | null
          renewals: number
          status: string
          terms_version: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_user_id: string
          close_reason?: string | null
          closed_at?: string | null
          created_at?: string
          created_network?: string | null
          domain?: string | null
          draft?: NonNullable<Json>
          expires_at?: string | null
          first_posted_at?: string | null
          first_seen?: string | null
          id?: string
          key: string
          kind: string
          live_rev?: number | null
          locale?: string | null
          pending_rev?: number | null
          placement?: string
          posted_at?: string | null
          poster_kind: string
          removed_reason?: string | null
          renewals?: number
          status?: string
          terms_version: string
          updated_at?: string
        }
        Update: {
          author_user_id?: string
          close_reason?: string | null
          closed_at?: string | null
          created_at?: string
          created_network?: string | null
          domain?: string | null
          draft?: NonNullable<Json>
          expires_at?: string | null
          first_posted_at?: string | null
          first_seen?: string | null
          id?: string
          key?: string
          kind?: string
          live_rev?: number | null
          locale?: string | null
          pending_rev?: number | null
          placement?: string
          posted_at?: string | null
          poster_kind?: string
          removed_reason?: string | null
          renewals?: number
          status?: string
          terms_version?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "self_posts_domain_fkey"
            columns: ["domain"]
            isOneToOne: false
            referencedRelation: "self_post_employers"
            referencedColumns: ["domain"]
          },
          {
            foreignKeyName: "self_posts_live_rev_exists"
            columns: ["id", "live_rev"]
            isOneToOne: false
            referencedRelation: "self_post_revisions"
            referencedColumns: ["post_id", "rev"]
          },
          {
            foreignKeyName: "self_posts_pending_rev_exists"
            columns: ["id", "pending_rev"]
            isOneToOne: false
            referencedRelation: "self_post_revisions"
            referencedColumns: ["post_id", "rev"]
          },
        ]
      }
      seniority_corrections: {
        Row: {
          corrected_level: string
          created_at: string
          detected_level: string
          detected_years: string | null
          id: string
          industry: string | null
          resume_text_length: number | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          corrected_level: string
          created_at?: string
          detected_level: string
          detected_years?: string | null
          id?: string
          industry?: string | null
          resume_text_length?: number | null
          visitor_id?: string | null
        }
        Update: {
          corrected_level?: string
          created_at?: string
          detected_level?: string
          detected_years?: string | null
          id?: string
          industry?: string | null
          resume_text_length?: number | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      shortlist_candidates: {
        Row: {
          candidate_jurisdiction: string | null
          created_at: string
          exclusions_applied: Json | null
          file_name: string | null
          flags: Json | null
          id: string
          interview_questions: Json | null
          jd_text_scored: string | null
          jd_version: number
          level_read: string | null
          model_version: string | null
          owner_id: string
          parsed_fields: Json | null
          redacted_text: string | null
          role_id: string
          score: number | null
          signals: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          candidate_jurisdiction?: string | null
          created_at?: string
          exclusions_applied?: Json | null
          file_name?: string | null
          flags?: Json | null
          id?: string
          interview_questions?: Json | null
          jd_text_scored?: string | null
          jd_version?: number
          level_read?: string | null
          model_version?: string | null
          owner_id: string
          parsed_fields?: Json | null
          redacted_text?: string | null
          role_id: string
          score?: number | null
          signals?: Json | null
          status?: string
        }
        Update: {
          candidate_jurisdiction?: string | null
          created_at?: string
          exclusions_applied?: Json | null
          file_name?: string | null
          flags?: Json | null
          id?: string
          interview_questions?: Json | null
          jd_text_scored?: string | null
          jd_version?: number
          level_read?: string | null
          model_version?: string | null
          owner_id?: string
          parsed_fields?: Json | null
          redacted_text?: string | null
          role_id?: string
          score?: number | null
          signals?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "shortlist_candidates_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "shortlist_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      shortlist_decisions: {
        Row: {
          action: string
          actor_email: string | null
          candidate_id: string
          created_at: string
          id: string
          new_value: string | null
          old_value: string | null
          owner_id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          candidate_id: string
          created_at?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          owner_id: string
          reason?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          candidate_id?: string
          created_at?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          owner_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shortlist_decisions_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "shortlist_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      shortlist_deletions: {
        Row: {
          candidate_id: string | null
          deleted_at: string
          how: string
          id: string
          owner_id: string
          role_id: string
          uploaded_at: string | null
          what: string
        }
        ComputedFields: never
        Insert: {
          candidate_id?: string | null
          deleted_at?: string
          how: string
          id?: string
          owner_id: string
          role_id: string
          uploaded_at?: string | null
          what: string
        }
        Update: {
          candidate_id?: string | null
          deleted_at?: string
          how?: string
          id?: string
          owner_id?: string
          role_id?: string
          uploaded_at?: string | null
          what?: string
        }
        Relationships: []
      }
      shortlist_demographics: {
        Row: {
          candidate_id: string
          created_at: string
          owner_id: string
          race_ethnicity: string | null
          sex: string | null
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          owner_id: string
          race_ethnicity?: string | null
          sex?: string | null
        }
        Update: {
          candidate_id?: string
          created_at?: string
          owner_id?: string
          race_ethnicity?: string | null
          sex?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shortlist_demographics_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "shortlist_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      shortlist_notices: {
        Row: {
          content: string
          id: string
          jurisdiction: string
          logged_at: string
          notice_type: string
          owner_id: string
          recipients: string | null
          role_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          content: string
          id?: string
          jurisdiction: string
          logged_at?: string
          notice_type: string
          owner_id: string
          recipients?: string | null
          role_id: string
          sent_at?: string
        }
        Update: {
          content?: string
          id?: string
          jurisdiction?: string
          logged_at?: string
          notice_type?: string
          owner_id?: string
          recipients?: string | null
          role_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shortlist_notices_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "shortlist_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      shortlist_roles: {
        Row: {
          created_at: string
          id: string
          jd_text: string
          jd_version: number
          jurisdiction: string
          owner_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          jd_text: string
          jd_version?: number
          jurisdiction?: string
          owner_id: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          jd_text?: string
          jd_version?: number
          jurisdiction?: string
          owner_id?: string
          title?: string
        }
        Relationships: []
      }
      showcase_excluded: {
        Row: {
          company_token: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          company_token: string
          reason?: string
        }
        Update: {
          company_token?: string
          reason?: string
        }
        Relationships: []
      }
      subscription_notices: {
        Row: {
          email: string
          kind: string
          pending_mail: Json | null
          provider_message_id: string | null
          queued_at: string
          sent_at: string | null
          subscription_id: string
        }
        ComputedFields: never
        Insert: {
          email: string
          kind: string
          pending_mail?: Json | null
          provider_message_id?: string | null
          queued_at?: string
          sent_at?: string | null
          subscription_id: string
        }
        Update: {
          email?: string
          kind?: string
          pending_mail?: Json | null
          provider_message_id?: string | null
          queued_at?: string
          sent_at?: string | null
          subscription_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      temp_resume_storage: {
        Row: {
          created_at: string | null
          expires_at: string
          job_description_text: string | null
          linkedin_text: string | null
          resume_text: string
          session_id: string
          writer_net: string | null
          writer_wide: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          expires_at?: string
          job_description_text?: string | null
          linkedin_text?: string | null
          resume_text: string
          session_id?: string
          writer_net?: string | null
          writer_wide?: string | null
        }
        Update: {
          created_at?: string | null
          expires_at?: string
          job_description_text?: string | null
          linkedin_text?: string | null
          resume_text?: string
          session_id?: string
          writer_net?: string | null
          writer_wide?: string | null
        }
        Relationships: []
      }
      used_stripe_sessions: {
        Row: {
          ip_address: string | null
          product_type: string | null
          session_id: string
          used_at: string
        }
        ComputedFields: never
        Insert: {
          ip_address?: string | null
          product_type?: string | null
          session_id: string
          used_at?: string
        }
        Update: {
          ip_address?: string | null
          product_type?: string | null
          session_id?: string
          used_at?: string
        }
        Relationships: []
      }
      user_applications: {
        Row: {
          applied_at: string
          apply_url: string | null
          company: string
          created_at: string
          fit_missing: Json | null
          fit_pct: number | null
          followed_up_at: string | null
          id: string
          interview_at: string | null
          job_id: string | null
          job_posting: string | null
          kit: Json | null
          kit_generated_at: string | null
          label: string | null
          location: string | null
          notes: string | null
          posting_checked_at: string | null
          posting_closed_at: string | null
          posting_closed_notified_at: string | null
          remind_on: string | null
          role: string
          scan_id: string | null
          scan_score: number | null
          status: string
          status_changed_at: string | null
          user_id: string
          written_by: string | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          apply_url?: string | null
          company: string
          created_at?: string
          fit_missing?: Json | null
          fit_pct?: number | null
          followed_up_at?: string | null
          id?: string
          interview_at?: string | null
          job_id?: string | null
          job_posting?: string | null
          kit?: Json | null
          kit_generated_at?: string | null
          label?: string | null
          location?: string | null
          notes?: string | null
          posting_checked_at?: string | null
          posting_closed_at?: string | null
          posting_closed_notified_at?: string | null
          remind_on?: string | null
          role?: string
          scan_id?: string | null
          scan_score?: number | null
          status?: string
          status_changed_at?: string | null
          user_id: string
          written_by?: string | null
        }
        Update: {
          applied_at?: string
          apply_url?: string | null
          company?: string
          created_at?: string
          fit_missing?: Json | null
          fit_pct?: number | null
          followed_up_at?: string | null
          id?: string
          interview_at?: string | null
          job_id?: string | null
          job_posting?: string | null
          kit?: Json | null
          kit_generated_at?: string | null
          label?: string | null
          location?: string | null
          notes?: string | null
          posting_checked_at?: string | null
          posting_closed_at?: string | null
          posting_closed_notified_at?: string | null
          remind_on?: string | null
          role?: string
          scan_id?: string | null
          scan_score?: number | null
          status?: string
          status_changed_at?: string | null
          user_id?: string
          written_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_applications_scan_id_fkey"
            columns: ["scan_id"]
            isOneToOne: false
            referencedRelation: "user_scans"
            referencedColumns: ["id"]
          },
        ]
      }
      user_job_searches: {
        Row: {
          created_at: string
          digest_attempted_at: string | null
          digest_cadence: string
          digest_last_sent_at: string | null
          digest_opt_in: boolean
          digest_paused_until: string | null
          fit_threshold: number
          id: string
          last_seen_at: string
          locale: string | null
          name: string
          params: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          digest_attempted_at?: string | null
          digest_cadence?: string
          digest_last_sent_at?: string | null
          digest_opt_in?: boolean
          digest_paused_until?: string | null
          fit_threshold?: number
          id?: string
          last_seen_at?: string
          locale?: string | null
          name: string
          params?: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          digest_attempted_at?: string | null
          digest_cadence?: string
          digest_last_sent_at?: string | null
          digest_opt_in?: boolean
          digest_paused_until?: string | null
          fit_threshold?: number
          id?: string
          last_seen_at?: string
          locale?: string | null
          name?: string
          params?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          closure_alerts_opt_in: boolean
          confirmed_experience: string | null
          confirmed_industry: string | null
          matching_resume_text: string | null
          matching_resume_updated_at: string | null
          matching_scan_id: string | null
          situation: string | null
          target_role: string | null
          target_score: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          closure_alerts_opt_in?: boolean
          confirmed_experience?: string | null
          confirmed_industry?: string | null
          matching_resume_text?: string | null
          matching_resume_updated_at?: string | null
          matching_scan_id?: string | null
          situation?: string | null
          target_role?: string | null
          target_score?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          closure_alerts_opt_in?: boolean
          confirmed_experience?: string | null
          confirmed_industry?: string | null
          matching_resume_text?: string | null
          matching_resume_updated_at?: string | null
          matching_scan_id?: string | null
          situation?: string | null
          target_role?: string | null
          target_score?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_scan_credits: {
        Row: {
          created_at: string
          credits_remaining: number
          email: string
          id: string
          total_credits_purchased: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credits_remaining?: number
          email: string
          id?: string
          total_credits_purchased?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          credits_remaining?: number
          email?: string
          id?: string
          total_credits_purchased?: number
          updated_at?: string
        }
        Relationships: []
      }
      user_scans: {
        Row: {
          ats_score: number
          created_at: string
          fix_plan: Json | null
          id: string
          industry: string | null
          label: string | null
          projected_score: number | null
          red_flag_count: number | null
          report_id: string | null
          resume_text: string | null
          user_id: string
          verdict: string | null
        }
        ComputedFields: never
        Insert: {
          ats_score: number
          created_at?: string
          fix_plan?: Json | null
          id?: string
          industry?: string | null
          label?: string | null
          projected_score?: number | null
          red_flag_count?: number | null
          report_id?: string | null
          resume_text?: string | null
          user_id: string
          verdict?: string | null
        }
        Update: {
          ats_score?: number
          created_at?: string
          fix_plan?: Json | null
          id?: string
          industry?: string | null
          label?: string | null
          projected_score?: number | null
          red_flag_count?: number | null
          report_id?: string | null
          resume_text?: string | null
          user_id?: string
          verdict?: string | null
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          created_at: string
          event_id: string
          event_type: string
          id: string
          payload: Json | null
          processed: boolean | null
          processing_error: string | null
          processing_time_ms: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          event_type: string
          id?: string
          payload?: Json | null
          processed?: boolean | null
          processing_error?: string | null
          processing_time_ms?: number | null
        }
        Update: {
          created_at?: string
          event_id?: string
          event_type?: string
          id?: string
          payload?: Json | null
          processed?: boolean | null
          processing_error?: string | null
          processing_time_ms?: number | null
        }
        Relationships: []
      }
      writing_tool_uses: {
        Row: {
          id: string
          tier: string
          tool: string
          used_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          tier: string
          tool: string
          used_at?: string
          user_id: string
        }
        Update: {
          id?: string
          tier?: string
          tool?: string
          used_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _mig_exec: { Args: { p_sql: string }; Returns: undefined }
      ab_purchase_known: { Args: { p_session_id: string }; Returns: boolean }
      account_erase_personal_data: {
        Args: { p_email: string; p_email_proven: boolean; p_user_id: string }
        Returns: Json
      }
      account_mailbox_proven: { Args: { p_user_id: string }; Returns: boolean }
      account_my_activity: { Args: { p_limit?: number }; Returns: Json }
      acquire_scan_slot: {
        Args: { p_max: number; p_ttl_seconds: number }
        Returns: string
      }
      add_scan_credits: {
        Args: { p_credits: number; p_email: string }
        Returns: boolean
      }
      admin_key_attempt: {
        Args: { p_address_hash: string; p_ok: boolean }
        Returns: boolean
      }
      affiliate_address_key: { Args: { p_email: string }; Returns: string }
      affiliate_approve_held_commissions: {
        Args: { p_hold_days?: number }
        Returns: number
      }
      affiliate_clicks_roll_up_and_prune: {
        Args: { p_keep_days?: number }
        Returns: number
      }
      affiliate_erase: { Args: { p_affiliate_id: string }; Returns: boolean }
      affiliate_export: { Args: { p_affiliate_id: string }; Returns: Json }
      affiliate_keyed_hash: {
        Args: { p_purpose: string; p_value: string }
        Returns: string
      }
      affiliate_link_mint: {
        Args: {
          p_affiliate_id?: string
          p_email?: string
          p_new_email?: string
          p_purpose: string
        }
        Returns: Json
      }
      affiliate_link_use: {
        Args: { p_new_password?: string; p_purpose: string; p_token: string }
        Returns: Json
      }
      affiliate_network_key: { Args: { p_addr: string }; Returns: string }
      affiliate_note_network: {
        Args: { p_affiliate_id: string }
        Returns: undefined
      }
      affiliate_returning_pro_customer: {
        Args: {
          p_before: string
          p_email: string
          p_stripe_session_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      affiliate_session_owner: { Args: { p_token: string }; Returns: string }
      affiliate_sign_out_everywhere: {
        Args: { p_affiliate_id: string }
        Returns: number
      }
      agent_adoption_metrics: {
        Args: { p_days: number }
        Returns: {
          keys_active_mcp: number
          keys_minted_agent: number
          keys_minted_other: number
          mcp_calls_total: number
          mcp_key_usage: Json
          mcp_prompt_calls_total: number
          mcp_prompt_usage: Json
          mcp_resource_calls_total: number
          mcp_resource_usage: Json
          mcp_searches: number
          mcp_searches_zero_results: number
          mcp_tool_calls_total: number
          mcp_tool_usage: Json
          metric_day: string
          passes_activated: number
          passes_activated_via_detail: Json
          passes_activated_via_key: number
          passes_activated_via_oauth: number
          passes_activated_via_unstamped: number
          passes_exhausted: number
          passes_sold: number
          unkeyed_address_calls_max: number
          unkeyed_addresses: number
          unkeyed_addresses_at_max: number
          unkeyed_calls: number
        }[]
      }
      agent_cancel_pending: {
        Args: { p_submission_id: number }
        Returns: boolean
      }
      agent_claim_submission: {
        Args: { p_lease_minutes?: number; p_worker: string }
        Returns: {
          answers: NonNullable<Json>
          apply_url: string
          attempts: number
          blockers: NonNullable<Json>
          claimable_at: string | null
          claimed_at: string | null
          claimed_by: string
          company: string
          company_token: string
          cover_letter: string
          created_at: string
          error: string
          fields: NonNullable<Json>
          fit_pct: number | null
          id: number
          pass_id: string | null
          pass_refunded_at: string | null
          posting_id: string
          prepared_at: string | null
          questions: NonNullable<Json>
          questions_are_real: boolean
          release_refusal: string
          released_at: string | null
          resume_version_id: string | null
          sent_answers: NonNullable<Json>
          sent_evidence: string
          source: string
          status: string
          submitted_at: string | null
          submitted_via: string | null
          title: string
          uncertain_at: string | null
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "agent_submissions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      agent_confirmation_gaps: {
        Args: { p_days?: number }
        Returns: {
          last_seen: string
          occurrences: number
          wording: string
        }[]
      }
      agent_digest_claim_batch: {
        Args: { p_limit: number }
        Returns: {
          ad_email: string
          ad_prev_attempted_at: string
          ad_prev_sent_at: string
          ad_user_id: string
        }[]
      }
      agent_employer_in_cooldown: {
        Args: { p_company: string; p_days: number; p_user_id: string }
        Returns: boolean
      }
      agent_fill_gaps: {
        Args: { p_days?: number }
        Returns: {
          last_seen: string
          occurrences: number
          source: string
          stage: string
          wording: string
        }[]
      }
      agent_maintenance_key_matches: {
        Args: { p_key: string }
        Returns: boolean
      }
      agent_mark_uncertain: {
        Args: { p_id: number; p_reason: string }
        Returns: undefined
      }
      agent_note_auto_release: { Args: { p_user_id: string }; Returns: number }
      agent_packet_decide: {
        Args: { p_decision: string; p_submission_id: number; p_user_id: string }
        Returns: {
          decide_reason: string
          decided_claimable_at: string
          decided_ok: boolean
        }[]
      }
      agent_packet_pass_funds: {
        Args: { p_pass_id: string; p_refunded_at: string }
        Returns: boolean
      }
      agent_pass_grant: {
        Args: {
          p_amount_cents: number
          p_applications_total: number
          p_daily_quota: number
          p_payment_intent_id: string
          p_rate_per_min: number
          p_session_hours: number
          p_shelf_days: number
          p_stripe_session_id: string
          p_user_id: string
        }
        Returns: {
          grant_reason: string
          granted_ok: boolean
          granted_pass_id: string
          was_duplicate: boolean
        }[]
      }
      agent_pass_metrics: {
        Args: { p_days: number }
        Returns: {
          activated_via_key: number
          activated_via_oauth: number
          activation_lag_p50_minutes: number
          activation_lag_p95_minutes: number
          applications_queued: number
          applications_refunded: number
          applications_submitted: number
          calls_per_pass_median: number
          calls_total: number
          moat_calls_total: number
          paid_undelivered: number
          passes_activated: number
          passes_closed_unused: number
          passes_exhausted: number
          passes_sold: number
          second_day_returns: number
          sessions_claimed: number
          shelf_expired_unused: number
          unactivated_backlog: number
          window_days: number
        }[]
      }
      agent_pass_packet_gives_back: {
        Args: {
          s: Omit<
            Database["public"]["Tables"]["agent_submissions"]["Row"],
            Database["public"]["Tables"]["agent_submissions"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      agent_pass_settle: { Args: { p_pass_id: string }; Returns: number }
      agent_prepare_now: { Args: Record<PropertyKey, never>; Returns: boolean }
      agent_queue_enqueue: {
        Args: {
          p_pass_funded: boolean
          p_posting_id: string
          p_row: Json
          p_user_id: string
        }
        Returns: {
          enqueue_reason: string
          enqueued_ok: boolean
          pass_apps_left: number
          queued_row_id: number
        }[]
      }
      agent_queue_refuse: {
        Args: { p_reason: string; p_row_id: number }
        Returns: boolean
      }
      agent_queue_unprepared: {
        Args: {
          p_limit: number
          p_pass_only: boolean
          p_statuses: string[]
          p_user_id: string
        }
        Returns: {
          apply_url: string
          category: string
          company: string
          company_token: string
          created_at: string
          decided_at: string | null
          fit_pct: number | null
          id: number
          location: string
          pass_id: string | null
          pass_refunded_at: string | null
          posted_at: string | null
          posting_id: string
          reasons: NonNullable<Json>
          salary: string
          search_id: number | null
          search_label: string
          status: string
          title: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "agent_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      agent_sender_online: {
        Args: { p_max_age_seconds?: number }
        Returns: boolean
      }
      agent_sender_public_status: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      agent_sender_state: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_mandates: number
          ever_seen: boolean
          last_seen: string
          offline_seconds: number
          pending_packets: number
        }[]
      }
      agent_sent_today: { Args: { p_user: string }; Returns: number }
      agent_subscription_live: { Args: { p_user_id: string }; Returns: boolean }
      agent_subscription_rows: {
        Args: { p_user_ids: string[] }
        Returns: {
          bound: boolean
          current_period_end: string
          email: string
          status: string
          updated_at: string
          user_id: string
        }[]
      }
      agent_unclaim_submission: {
        Args: { p_hold_minutes?: number; p_submission_id: number }
        Returns: boolean
      }
      agent_work_pending: { Args: Record<PropertyKey, never>; Returns: Json }
      agent_worker_ping: {
        Args: { p_claimed?: number; p_version?: string; p_worker: string }
        Returns: undefined
      }
      alerts_cron_key_matches: { Args: { p_key: string }; Returns: boolean }
      analytics_actor: {
        Args: { p_user: string; p_visitor: string }
        Returns: string
      }
      analytics_actors: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: {
          actor: string
          country: string
          device: string
          events: number
          first_at: string
          last_at: string
          searches: number
          source_class: string
          user_id: string
          visitor_id: string
        }[]
      }
      analytics_agents: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      analytics_capture: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      analytics_cohorts: {
        Args: {
          p_filter?: Json
          p_from: string
          p_to: string
          p_weeks?: number
        }
        Returns: Json
      }
      analytics_conversion: {
        Args: {
          p_dim?: string
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      analytics_daily_series: {
        Args: { p_filter?: Json; p_from: string; p_to: string }
        Returns: {
          day: string
          events: number
          members: number
          page_views: number
          searches: number
          visitors: number
        }[]
      }
      analytics_day_rows: {
        Args: { p_filter?: Json; p_from: string; p_to: string }
        Returns: {
          all_searches: number
          applies: number
          clicks: number
          day: string
          errors: number
          events: number
          fits: number
          page_views: number
          saves: number
          searches: number
          sign_ups: number
          user_id: string
          visitor_id: string
        }[]
      }
      analytics_existing: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      analytics_freshness: { Args: Record<PropertyKey, never>; Returns: Json }
      analytics_frustration: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: {
          actors: number
          element: string
          events: number
          kind: string
          route: string
        }[]
      }
      analytics_funnel: {
        Args: {
          p_filter?: Json
          p_from: string
          p_steps: string[]
          p_to: string
        }
        Returns: {
          actors: number
          step: string
          step_no: number
        }[]
      }
      analytics_get_found: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      analytics_get_found_week: {
        Args: { p_filter?: Json; p_to: string }
        Returns: Json
      }
      analytics_health: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      analytics_ingest: {
        Args: {
          p_bucket: string
          p_events: Json
          p_hour_cap?: number
          p_meta?: Json
        }
        Returns: Json
      }
      analytics_ingest_refused: {
        Args: { p_batches: number; p_events: number; p_reason: string }
        Returns: undefined
      }
      analytics_insights: {
        Args: { p_filter?: Json; p_from: string; p_to: string }
        Returns: Json
      }
      analytics_is_search: {
        Args: { p_filter: Json; p_name: string; p_props: Json }
        Returns: boolean
      }
      analytics_journeys: {
        Args: {
          p_filter?: Json
          p_from: string
          p_kind?: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      analytics_landing_family: { Args: { p_path: string }; Returns: string }
      analytics_landing_path: { Args: { p_path: string }; Returns: string }
      analytics_live: {
        Args: { p_limit?: number; p_minutes?: number }
        Returns: Json
      }
      analytics_lookup: { Args: { p_query: string }; Returns: Json }
      analytics_mark_days: { Args: { p_at: string[] }; Returns: undefined }
      analytics_outcome_failed: {
        Args: {
          p_error: string
          p_key: string
          p_kind: string
          p_label: string
        }
        Returns: Json
      }
      analytics_outcome_row: {
        Args: {
          p_dashboard: number
          p_dashboard_basis: string
          p_extra?: Json
          p_key: string
          p_kind: string
          p_label: string
          p_source: number
          p_source_basis: string
        }
        Returns: Json
      }
      analytics_outcomes_reconcile: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      analytics_overview: {
        Args: { p_filter?: Json; p_from: string; p_to: string }
        Returns: Json
      }
      analytics_owner_tz: { Args: Record<PropertyKey, never>; Returns: string }
      analytics_pages: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      analytics_passive: { Args: { p_name: string }; Returns: boolean }
      analytics_paths: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      analytics_quality: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      analytics_raw: {
        Args: {
          p_before?: string
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_name?: string
          p_to: string
        }
        Returns: Json
      }
      analytics_raw_page: {
        Args: {
          p_before_at?: string
          p_before_id?: string
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_name?: string
          p_to: string
        }
        Returns: Json
      }
      analytics_referrer_group: {
        Args: {
          p_source_class: string
          p_utm_medium: string
          p_utm_source: string
        }
        Returns: string
      }
      analytics_referrer_host: { Args: { p_referrer: string }; Returns: string }
      analytics_retention: {
        Args: {
          p_filter?: Json
          p_from: string
          p_to: string
          p_weeks?: number
        }
        Returns: {
          active: number
          cohort: string
          size: number
          week: number
        }[]
      }
      analytics_rollup: { Args: { p_day: string }; Returns: number }
      analytics_rollup_check: { Args: { p_day: string }; Returns: Json }
      analytics_rollup_recent: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      analytics_scope: {
        Args: { p_filter: Json; p_from: string; p_to: string }
        Returns: {
          at: string
          bot_reason: string | null
          browser: string | null
          consent: string
          country: string | null
          device: string | null
          element: string | null
          event_id: string
          is_bot: boolean
          language: string | null
          name: string
          os: string | null
          position: number | null
          props: NonNullable<Json>
          received_at: string
          referrer: string | null
          route: string | null
          screen: string | null
          search_id: string | null
          seq: number | null
          session_id: string | null
          source_class: string | null
          target_id: string | null
          target_kind: string | null
          timezone: string | null
          user_id: string | null
          utm_campaign: string | null
          utm_medium: string | null
          utm_source: string | null
          visitor_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "analytics_events"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      analytics_search_class: { Args: { p_caller: string }; Returns: string }
      analytics_search_counted: {
        Args: { p_caller: string; p_filter: Json }
        Returns: boolean
      }
      analytics_searches: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      analytics_seg_match: {
        Args: {
          p_country: string
          p_device: string
          p_filter: Json
          p_is_bot: boolean
          p_signed_in: boolean
          p_source: string
        }
        Returns: boolean
      }
      analytics_series: {
        Args: { p_filter?: Json; p_from: string; p_to: string }
        Returns: Json
      }
      analytics_session_lengths: {
        Args: { p_filter?: Json; p_from: string; p_to: string }
        Returns: Json
      }
      analytics_sessions: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      analytics_tally: {
        Args: {
          p_duplicate: number
          p_events: number
          p_limited: number
          p_meta?: Json
          p_recorded: number
        }
        Returns: undefined
      }
      analytics_timeline: {
        Args: { p_limit?: number; p_user?: string; p_visitor?: string }
        Returns: Json
      }
      analytics_top: {
        Args: {
          p_dim: string
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_name?: string
          p_to: string
        }
        Returns: {
          actors: number
          events: number
          key: string
        }[]
      }
      analytics_tz: { Args: { p_filter: Json }; Returns: string }
      analytics_week_change: {
        Args: { p_prev: number; p_this: number }
        Returns: Json
      }
      analytics_zero_searches: {
        Args: {
          p_filter?: Json
          p_from: string
          p_limit?: number
          p_to: string
        }
        Returns: Json
      }
      api_expensive_take: {
        Args: {
          p_endpoint: string
          p_global_per_minute: number
          p_n: number
          p_partial?: boolean
          p_per_day: number
          p_per_minute: number
          p_subject: string
        }
        Returns: {
          et_bound: string
          et_day_left: number
          et_granted: number
          et_minute_left: number
          et_retry_after_s: number
        }[]
      }
      api_key_check: {
        Args: { p_endpoint: string; p_key_hash: string }
        Returns: {
          api_key_id: string
          deny_reason: string
          is_allowed: boolean
          key_tier: string
          pass_apps_left: number
          pass_ends_at: string
          quota_limit: number
          quota_used: number
          rate_limit: number
          rate_used: number
        }[]
      }
      api_key_fit_allowance: {
        Args: { p_endpoint: string; p_key_id: string }
        Returns: {
          fa_confirmed: boolean
          fa_proven: boolean
          fa_used: number
          fa_user_id: string
        }[]
      }
      api_key_fit_unscored: {
        Args: { p_endpoint: string; p_key_id: string }
        Returns: boolean
      }
      api_key_issue: {
        Args: {
          p_key_hash: string
          p_key_prefix: string
          p_net: string
          p_token_hash: string
        }
        Returns: {
          ik_issued: boolean
          ik_key_id: string
          ik_quota: number
          ik_rate: number
          ik_reason: string
          ik_retired: string[]
          ik_tier: string
        }[]
      }
      api_key_issue_agent: {
        Args: {
          p_email: string
          p_key_hash: string
          p_key_prefix: string
          p_net?: string
          p_user_id: string
          p_via?: string
        }
        Returns: {
          deny_reason: string
          issued_key_id: string
          issued_ok: boolean
          rotated_prior: boolean
        }[]
      }
      api_key_mailbox: { Args: { p_email: string }; Returns: string }
      api_key_request_open: {
        Args: {
          p_email: string
          p_name: string
          p_net: string
          p_token_hash: string
        }
        Returns: {
          rq_live_keys: number
          rq_reason: string
          rq_send: boolean
        }[]
      }
      api_key_request_unsent: {
        Args: { p_token_hash: string }
        Returns: boolean
      }
      api_key_retire_idle: { Args: Record<PropertyKey, never>; Returns: number }
      application_form_cache_put: {
        Args: {
          p_form: Json
          p_ok: boolean
          p_posting_id: string
          p_vendor: string
        }
        Returns: undefined
      }
      apply_posting_corrections: { Args: { p_patches: Json }; Returns: number }
      auth_changed_since: {
        Args: { p_since: string; p_user_id: string }
        Returns: boolean
      }
      auth_sign_in_addresses: {
        Args: { p_at: string; p_user_id: string }
        Returns: string[]
      }
      auth_user_has_password: { Args: { p_user_id: string }; Returns: boolean }
      backfill_degree_req: {
        Args: { p_read_seconds?: number; p_rows?: number }
        Returns: Json
      }
      board_multi_site_title_share: {
        Args: { p_tokens: string[] }
        Returns: {
          company_token: string
          multi_site_n: number
          multi_site_title_share: number
        }[]
      }
      board_recency_ladder: {
        Args: { p_fresh_days?: number; p_step?: number }
        Returns: Json
      }
      board_serving_count: { Args: Record<PropertyKey, never>; Returns: number }
      bootstrap_queue_append: { Args: { p_tokens: string[] }; Returns: number }
      bootstrap_queue_stamp: {
        Args: { p_selected: number }
        Returns: undefined
      }
      bootstrap_queue_take: {
        Args: {
          p_n: number
          p_skip: string[]
          p_stamp_version: boolean
          p_version: string
        }
        Returns: Json
      }
      build_missing_since_index_oneshot: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      build_sitemap_day_index_oneshot: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      build_speed_indexes_oneshot: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      category_knn: {
        Args: { k?: number; q: string }
        Returns: {
          field: string
          id: string
          sim: number
          title: string
        }[]
      }
      check_global_rate_limit: {
        Args: {
          p_ip: string
          p_max_requests?: number
          p_window_minutes?: number
        }
        Returns: boolean
      }
      check_rate_limit: {
        Args: {
          p_function: string
          p_ip: string
          p_max_requests: number
          p_window_minutes?: number
        }
        Returns: boolean
      }
      check_user_health: {
        Args: { p_visitor_id: string }
        Returns: {
          error_trend: string
          primary_issue: string
          recent_errors: number
          recommendation: string
          status: string
        }[]
      }
      classify_degree_req: {
        Args: { p_text: string }
        Returns: Record<string, unknown>
      }
      cleanup_expired_analyses: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cleanup_expired_cache: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cleanup_expired_stripe_sessions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cleanup_expired_temp_resumes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cleanup_old_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      client_callable_census: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      client_callable_unlisted_names: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      client_table_grants: { Args: Record<PropertyKey, never>; Returns: Json }
      client_write_allowed: {
        Args: {
          p_ceiling: number
          p_per_address: number
          p_scope: string
          p_window_minutes: number
        }
        Returns: boolean
      }
      client_write_budget_left: {
        Args: {
          p_ceiling: number
          p_per_address: number
          p_scope: string
          p_window_minutes: number
        }
        Returns: number
      }
      collect_company_flow: { Args: { p_date?: string }; Returns: number }
      company_facts: {
        Args: { p_tokens: string[] }
        Returns: {
          cf_computed_at: string
          cf_facts: Json
          cf_state: string
          cf_token: string
        }[]
      }
      compare_cohorts: {
        Args: {
          p_cohort_a: string
          p_cohort_b: string
          p_days_back?: number
          p_dimension?: string
        }
        Returns: {
          cohort_a_value: number
          cohort_b_value: number
          difference: number
          lift_percent: number
          metric: string
        }[]
      }
      count_jobs_capped: {
        Args: {
          p_cap?: number
          p_category?: string
          p_companies?: string[]
          p_country?: string
          p_department?: string
          p_employment_type?: string
          p_exclude_agencies?: boolean
          p_experience?: string[]
          p_fresh_cutoff: string
          p_include_unstated?: boolean
          p_location?: string
          p_max_age_days?: number
          p_max_years?: number
          p_pay_basis?: string
          p_pay_stated?: boolean
          p_posted_after?: string
          p_q?: string
          p_remote?: boolean
          p_salary_ceiling?: number
          p_salary_floor?: number
          p_sources?: string[]
          p_work_mode?: string
        }
        Returns: {
          capped: boolean
          n: number
        }[]
      }
      cron_http_answers: {
        Args: { p_error_minutes?: number; p_minutes?: number }
        Returns: {
          available: boolean
          error_window_responses: number
          last_error_at: string
          last_error_sample: string
          last_error_status: number
          last_refused_at: string
          last_refused_sample: string
          last_refused_status: number
          not_found: number
          refused: number
          responses: number
          server_errors: number
          timed_out: number
        }[]
      }
      cron_http_refusals: {
        Args: { p_minutes?: number }
        Returns: {
          available: boolean
          last_refused_at: string
          last_refused_sample: string
          last_refused_status: number
          refused: number
          responses: number
          server_errors: number
          timed_out: number
        }[]
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      delete_analysis_by_share_id: {
        Args: { p_share_id: string }
        Returns: boolean
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      delivery_error_is_transient: {
        Args: { p_error: string }
        Returns: boolean
      }
      detect_user_error_spikes: {
        Args: {
          p_baseline_hours?: number
          p_recent_minutes?: number
          p_spike_threshold?: number
        }
        Returns: {
          baseline_hourly_rate: number
          is_spike: boolean
          last_error_at: string
          recent_error_count: number
          recent_error_types: string[]
          spike_multiplier: number
          visitor_id: string
        }[]
      }
      email_cron_key_matches: { Args: { p_key: string }; Returns: boolean }
      email_delivery_health: {
        Args: { p_hours?: number }
        Returns: {
          last_at: string
          n: number
          status: string
          stuck: number
        }[]
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      employer_key: {
        Args: { p_source: string; p_token: string }
        Returns: string
      }
      employer_outlook: {
        Args: {
          p_fall_is_caution?: boolean
          p_layoff_days?: number
          p_token: string
        }
        Returns: Json
      }
      employer_perk_audit_draw: {
        Args: { p_perk: string; p_rows?: number; p_version: number }
        Returns: Json
      }
      employer_perk_audit_record: {
        Args: {
          p_correct: number
          p_draw_id: number
          p_judged: number
          p_mode: string
          p_note?: string
          p_perk: string
          p_version: number
        }
        Returns: Json
      }
      employer_perk_audit_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      employer_perk_extractor_version: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      employer_perk_rollup_tick: {
        Args: { p_budget_ms?: number }
        Returns: Json
      }
      employer_perk_store: {
        Args: {
          p_cursor: string
          p_done: boolean
          p_lines: Json
          p_rows: Json
          p_token: string
          p_version: number
        }
        Returns: Json
      }
      employer_perk_sweep_due: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      employer_perk_sweep_take: {
        Args: { p_budget_ms?: number; p_limit: number; p_version: number }
        Returns: {
          agency: boolean
          body: string
          company_token: string
          country: string
          posting_id: string
          source: string
          text_hash: string
          title: string
        }[]
      }
      employer_profile_lease_release: {
        Args: { p_holder: string; p_name: string }
        Returns: boolean
      }
      employer_profile_lease_take: {
        Args: { p_holder: string; p_name: string; p_seconds: number }
        Returns: boolean
      }
      employer_profile_set_pause: {
        Args: { p_note?: string; p_publish?: boolean; p_sweep?: boolean }
        Returns: Json
      }
      employer_profiles_cron_key_matches: {
        Args: { p_key: string }
        Returns: boolean
      }
      employer_segment: { Args: { p_token: string }; Returns: string }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      enqueue_email_delayed: {
        Args: { delay_seconds: number; payload: Json; queue_name: string }
        Returns: number
      }
      fill_curve_tokens_within_cap: {
        Args: { p_query: string; p_role: string; p_tokens: string[] }
        Returns: string[]
      }
      finish_delivery_generation: {
        Args: {
          p_duration_ms?: number
          p_lease_token: string
          p_model?: string
          p_status?: string
          p_stripe_session_id: string
        }
        Returns: boolean
      }
      fuzzy_title_search: {
        Args: {
          p_category?: string
          p_companies?: string[]
          p_country?: string
          p_department?: string
          p_employment_type?: string
          p_exclude_agencies?: boolean
          p_experience?: string[]
          p_fresh_cutoff: string
          p_include_unstated?: boolean
          p_limit?: number
          p_location?: string
          p_max_age_days?: number
          p_max_years?: number
          p_pay_basis?: string
          p_pay_stated?: boolean
          p_posted_after?: string
          p_q: string
          p_remote?: boolean
          p_salary_ceiling?: number
          p_salary_floor?: number
          p_vendors?: string[]
          p_work_mode?: string
        }
        Returns: {
          agency: boolean
          apply_url: string
          category: string
          company: string
          company_token: string
          country: string
          department: string
          employment_type: string
          experience_band: string
          id: string
          last_seen: string
          location: string
          min_years: number
          missing_since: string
          posted_at: string
          remote: boolean
          salary: string
          salary_currency: string
          salary_max_annual: number
          salary_min_annual: number
          salary_period: string
          source: string
          title: string
          total_rows: number
          work_mode: string
        }[]
      }
      get_ab_test_stats: {
        Args: { p_test_name: string }
        Returns: {
          conversion_rate: number
          conversions: number
          variant: string
          views: number
        }[]
      }
      get_actively_hiring_companies: {
        Args: { p_limit?: number }
        Returns: {
          at_risk_14d: number
          closed_90d: number
          company: string
          company_token: string
          dated_n: number
          dated_share: number
          feed_total: number
          feed_total_at: string
          fill_incidence_14d: number
          fill_incidence_14d_hi: number
          fill_incidence_14d_lo: number
          filled_roles_ceiling: number
          fills_le_14d: number
          fills_window_days: number
          open_roles: number
          p50_days_open: number
          relist_share_floor: number
          relisted_roles_floor: number
          repost_events_floor: number
          tracking_days: number
        }[]
      }
      get_affiliate_clicks: {
        Args: { p_days_back?: number; p_session_token: string }
        Returns: {
          click_count: number
          click_date: string
          unique_referrers: number
        }[]
      }
      get_affiliate_dashboard: {
        Args: { p_session_token: string }
        Returns: Json
      }
      get_affiliate_stats_by_date: {
        Args: {
          p_end_date?: string
          p_session_token: string
          p_start_date?: string
        }
        Returns: {
          conversion_rate: number
          paid_out: number
          pending_payout: number
          total_clicks: number
          total_conversions: number
          total_revenue: number
        }[]
      }
      get_ageout_basis: { Args: Record<PropertyKey, never>; Returns: Json }
      get_ai_generation_metrics_hourly: {
        Args: { p_hours_back?: number }
        Returns: {
          avg_duration_ms: number
          failed_generations: number
          hour_bucket: string
          success_rate: number
          successful_generations: number
          total_generations: number
        }[]
      }
      get_ai_quality_stats: {
        Args: { p_hours_back?: number }
        Returns: {
          avg_duration_ms: number
          p95_duration_ms: number
          parse_failures: number
          recent_errors: Json
          success_rate: number
          successful: number
          total_generations: number
        }[]
      }
      get_analysis_by_share_id: {
        Args: { share_id_param: string }
        Returns: {
          analysis_result: Json
          created_at: string
          id: string
          share_id: string
        }[]
      }
      get_application_lifecycle: {
        Args: { p_job_ids: string[] }
        Returns: {
          closed_at: string
          closed_at_is_observation: boolean
          days_standing: number
          job_id: string
          outcome: string
          relisted: boolean
        }[]
      }
      get_apply_hosts: {
        Args: Record<PropertyKey, never>
        Returns: {
          host: string
          postings: number
        }[]
      }
      get_audit_result: { Args: Record<PropertyKey, never>; Returns: Json }
      get_board_anon_hourly: {
        Args: { p_hours?: number }
        Returns: {
          bh_addresses: number
          bh_addresses_over_cap: number
          bh_bare_requests: number
          bh_country: string
          bh_hour: string
          bh_kind: string
          bh_over_cap: number
          bh_requests: number
          bh_top_address_requests: number
        }[]
      }
      get_board_anon_networks: {
        Args: { p_hours?: number; p_limit?: number }
        Returns: {
          bn_hour: string
          bn_kind: string
          bn_net: string
          bn_over_cap: number
          bn_pass: string
          bn_requests: number
        }[]
      }
      get_board_flow: {
        Args: { p_hours?: number }
        Returns: {
          closed: number
          computed_at: string
          departed: number
          intake: number
          serving: number
          serving_basis: string
          serving_delta: number
          serving_prev: number
          superseded: number
          window_hours: number
        }[]
      }
      get_board_velocity: {
        Args: { days?: number; top_n?: number }
        Returns: {
          company_token: string
          recent: number
        }[]
      }
      get_board_vendor_counts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_cached_response: {
        Args: { p_cache_key: string; p_function_name: string }
        Returns: Json
      }
      get_category_fill_curve: {
        Args: { p_days?: number; p_min_n?: number }
        Returns: {
          admitted_boards_14: number
          admitted_boards_30: number
          ageouts_at_30: number
          category: string
          cohort_from: string
          cohort_to: string
          dated_cohort_n_30: number
          dated_coverage: number
          events_30: number
          fill_rate_14: number
          fill_rate_14_hi: number
          fill_rate_14_lo: number
          fills_30: number
          fills_le_14: number
          gate_share_30: number
          median_censored: boolean
          median_days_to_fill: number
          n_at_risk_14: number
          n_at_risk_30: number
          relist_rate_14: number
          relist_rate_30: number
          relists_30: number
          still_open_14: number
          still_open_30: number
          still_open_30_hi: number
          still_open_30_k1: number
          still_open_30_k3: number
          still_open_30_lo: number
          sufficient: boolean
          sufficient_30: boolean
          sum_check_30: number
          taken_down_30: number
          top_board_share_30: number
          window_days: number
        }[]
      }
      get_category_fill_speed: {
        Args: { p_days?: number; p_min_closures?: number }
        Returns: {
          category: string
          closures: number
          median_days_open: number
          p75_days_open: number
          window_days: number
        }[]
      }
      get_checkout_funnel: {
        Args: { p_hours_back?: number }
        Returns: {
          checkout_to_payment_rate: number
          checkouts_started: number
          content_generated: number
          end_to_end_rate: number
          fully_delivered: number
          payment_to_delivery_rate: number
          payments_completed: number
        }[]
      }
      get_closure_population: {
        Args: Record<PropertyKey, never>
        Returns: {
          as_of: string
          boards_first_lap: number
          boards_full_read: number
          boards_lap_pending: number
          boards_lap_proven: number
          boards_unobserved: number
          boards_unprovable: number
          closures_full_read: number
          closures_lap: number
          closures_lap_backfill: number
          closures_pre_basis: number
          first_lap_earliest: string
          postings_full_read: number
          postings_lap_pending: number
          postings_lap_proven: number
          postings_unobserved: number
          postings_unprovable: number
        }[]
      }
      get_company_claim_status: { Args: { p_token: string }; Returns: Json }
      get_company_directory_facts: {
        Args: { p_category?: string; p_open_for?: string[]; p_tokens: string[] }
        Returns: {
          agency: boolean
          company: string
          company_token: string
          countries: Json
          entry_n: number
          field_open_n: number
          fields: Json
          hybrid_n: number
          newest_at: string
          onsite_n: number
          open_at: string
          open_n: number
          pay_currency: string
          pay_mid_max: number
          pay_mid_min: number
          pay_n: number
          pay_range_n: number
          places: Json
          posted_7d_capped: boolean
          posted_7d_n: number
          read_at: string
          read_n: number
          remote_n: number
          top_category: string
          top_category_n: number
          trend_day: string
          trend_n: number[]
        }[]
      }
      get_company_fill_curve: {
        Args: { p_tokens: string[] }
        Returns: {
          absorption: number
          ageouts_90d: number
          ageouts_at_30: number
          churn: number
          cohort_from: string
          cohort_to: string
          company_token: string
          dated_coverage: number
          dated_n: number
          events_30: number
          feed_capped: boolean
          feed_read_at: string
          feed_state: string
          feed_total: number
          fill_rate_14: number
          fill_rate_14_hi: number
          fill_rate_14_lo: number
          fill_rate_30: number
          fill_rate_7: number
          fill_through: number
          filled_roles_90d: number
          fills_30: number
          fills_90d: number
          fills_le_14: number
          insufficient_reason_30: string
          late_sighted_30: number
          median_censored: boolean
          median_days_to_fill: number
          multi_site_n: number
          multi_site_title_share: number
          n_at_risk_14: number
          n_at_risk_30: number
          observability_bucket: string
          open_roles: number
          relist_rate_14: number
          relist_rate_30: number
          relisted_roles_90d: number
          relists_30: number
          relists_90d: number
          still_open_14: number
          still_open_30: number
          still_open_30_hi: number
          still_open_30_lo: number
          sufficient: boolean
          sufficient_30: boolean
          sum_check_30: number
          taken_down_30: number
          tracking_days: number
          undated_n: number
          undated_open: number
          watched_from: string
        }[]
      }
      get_company_financials: { Args: { p_token: string }; Returns: Json }
      get_company_growth: {
        Args: { p_tokens: string[] }
        Returns: {
          baseline_day: string
          baseline_served: number
          board_days_bad: number
          board_days_ok: number
          company_token: string
          days_expected: number
          days_observed: number
          first_snapshot_day: string
          latest_day: string
          latest_served: number
          ledger_days_expected: number
          net: number
          observed_arrivals: number
          rate: number
          removed_departures: number
          tenure_censored: boolean
          tenure_days: number
          unknown_reason: string
          untracked_departures: number
          verdict: string
          window_days: number
        }[]
      }
      get_company_hiring_health: {
        Args: { p_tokens: string[] }
        Returns: {
          closed_90d: number
          company_token: string
          feed_total: number
          median_days_open: number
          median_days_to_close: number
          open_roles: number
          superseded_90d: number
          tracking_days: number
        }[]
      }
      get_company_intel: { Args: { p_token: string }; Returns: Json }
      get_company_suggest: {
        Args: { p_q: string }
        Returns: {
          feed_total: number
          feed_total_at: string
          name: string
          open_roles: number
          tokens: string[]
        }[]
      }
      get_country_facet: {
        Args: Record<PropertyKey, never>
        Returns: {
          country: string
          n: number
        }[]
      }
      get_cron_health: {
        Args: { p_hours?: number }
        Returns: {
          ch_active: boolean
          ch_failed: number
          ch_jobname: string
          ch_last_seconds: number
          ch_last_start: string
          ch_last_status: string
          ch_max_seconds: number
          ch_runs: number
          ch_schedule: string
          ch_timeout: string
          ch_timeouts: number
        }[]
      }
      get_date_coverage: {
        Args: Record<PropertyKey, never>
        Returns: {
          computed_at: string
          dated: number
          source: string
          total: number
        }[]
      }
      get_db_size_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      get_delivery_health: {
        Args: { p_hours_back?: number }
        Returns: {
          avg_generation_time_ms: number
          delivery_rate: number
          email_failed: number
          fully_delivered: number
          generation_failed: number
          pending: number
          recent_failures: Json
          total_orders: number
        }[]
      }
      get_email_health: {
        Args: { p_hours_back?: number }
        Returns: {
          failed_emails: number
          recent_emails: Json
          success_rate: number
          successful_emails: number
          total_emails: number
        }[]
      }
      get_email_metrics_hourly: {
        Args: { p_hours_back?: number }
        Returns: {
          failed_emails: number
          hour_bucket: string
          success_rate: number
          successful_emails: number
          total_emails: number
        }[]
      }
      get_embed_batch: {
        Args: { p_limit?: number }
        Returns: {
          company: string
          descr: string
          has_desc: boolean
          id: string
          location: string
          title: string
        }[]
      }
      get_employer_benchmarks: {
        Args: { p_days?: number; p_limit?: number; p_min_closures?: number }
        Returns: {
          closures: number
          company: string
          median_days_open: number
          observed_days: number
          window_days: number
        }[]
      }
      get_employer_layoff_filings: {
        Args: { p_tokens: string[] }
        Returns: {
          lf_company_token: string
          lf_effective_date: string
          lf_event_basis: string
          lf_event_date: string
          lf_event_type: string
          lf_filer: string
          lf_form: string
          lf_headcount: number
          lf_is_temporary: boolean
          lf_more_n: number
          lf_pct: number
          lf_public_basis: string
          lf_public_date: string
          lf_read_at: string
          lf_relation: string
          lf_site: string
          lf_source: string
          lf_source_name: string
          lf_source_url: string
          lf_state: string
          lf_workers: number
          lf_workforce: boolean
        }[]
      }
      get_employer_layoff_filings_all: {
        Args: { p_token: string }
        Returns: {
          la_company_token: string
          la_effective_date: string
          la_event_basis: string
          la_event_date: string
          la_event_type: string
          la_filer: string
          la_form: string
          la_headcount: number
          la_is_temporary: boolean
          la_pct: number
          la_public_basis: string
          la_public_date: string
          la_read_at: string
          la_relation: string
          la_site: string
          la_source: string
          la_source_name: string
          la_source_url: string
          la_state: string
          la_total_n: number
          la_workers: number
          la_workforce: boolean
        }[]
      }
      get_employer_lca_wages: {
        Args: {
          p_soc_code?: string
          p_tokens: string[]
          p_worksite_state?: string
        }
        Returns: {
          ow_company_token: string
          ow_coverage_from: string
          ow_coverage_to: string
          ow_employer_cells_n: number
          ow_employer_filings_n: number
          ow_filings_n: number
          ow_fiscal_quarter: string
          ow_match_basis: string
          ow_published_on: string
          ow_soc_code: string
          ow_soc_title: string
          ow_source_file: string
          ow_source_url: string
          ow_wage_high: number
          ow_wage_low: number
          ow_wage_median: number
          ow_worksite_state: string
        }[]
      }
      get_employer_perks: { Args: { p_token: string }; Returns: Json }
      get_empty_boards: { Args: { p_tokens: string[] }; Returns: string[] }
      get_entry_level_companies: {
        Args: { p_limit?: number }
        Returns: {
          company: string
          company_token: string
          entry_roles: number
          open_roles: number
        }[]
      }
      get_entry_level_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          by_category: Json
          companies_with_entry: number
          remote_entry: number
          total_entry: number
          total_open: number
        }[]
      }
      get_error_diagnostics: {
        Args: { p_hours_back?: number }
        Returns: {
          affected_functions: string[]
          avg_per_user: number
          error_code: string
          error_count: number
          error_type: string
          most_recent: string
          sample_message: string
          unique_users: number
        }[]
      }
      get_explore_cache: { Args: Record<PropertyKey, never>; Returns: Json }
      get_explore_denominators: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_explore_field_grid: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_failed_deliveries_for_retry: {
        Args: {
          p_include_generating?: boolean
          p_include_unmailed?: boolean
          p_limit?: number
        }
        Returns: {
          customer_email: string
          id: string
          metadata: Json
          product_name: string
          product_type: string
          retry_count: number
          status: string
          stripe_session_id: string
        }[]
      }
      get_field_role_rows: {
        Args: { p_min_n?: number; p_per_field?: number }
        Returns: Json
      }
      get_filter_coverage: { Args: Record<PropertyKey, never>; Returns: Json }
      get_freshness_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          boards: number
          computed_at: string
          max_min: number
          p50_min: number
          p95_min: number
        }[]
      }
      get_function_error_rates: {
        Args: { p_hours_back?: number }
        Returns: {
          error_types: string[]
          function_name: string
          last_error_at: string
          sample_message: string
          total_errors: number
        }[]
      }
      get_funnel_cohort_stats: {
        Args: { p_cohort_dimension?: string; p_days_back?: number }
        Returns: {
          checkout_rate: number
          checkout_started: number
          cohort_value: string
          conversion_rate: number
          landing_view: number
          product_clicked: number
          purchase_completed: number
          results_viewed: number
          scan_completed: number
          scan_rate: number
          scan_started: number
          upload_completed: number
          upload_rate: number
          upload_started: number
          view_rate: number
        }[]
      }
      get_geo_latency_stats: {
        Args: { p_hours_back?: number }
        Returns: {
          avg_latency_ms: number
          country: string
          failed_scans: number
          failure_rate: number
          max_latency_ms: number
          min_latency_ms: number
          p50_latency_ms: number
          p95_latency_ms: number
          total_scans: number
        }[]
      }
      get_ghost_job_index_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          closed_90d: number
          computed_at: string
          median_days_open: number
          median_days_to_close: number
          observed_days: number
          open_window_days: number
          posted_coverage_pct: number
          stale_parts: string[]
          total_companies: number
          total_company_names: number
          total_open: number
        }[]
      }
      get_heartbeat_history: {
        Args: { p_function?: string; p_hours?: number; p_limit?: number }
        Returns: {
          checks_passed: Json
          created_at: string
          error_message: string
          function_name: string
          id: string
          probes: Json
          response_time_ms: number
          status: string
          test_passed: boolean
        }[]
      }
      get_hiring_trends: {
        Args: Record<PropertyKey, never>
        Returns: {
          closed: number
          closed_flagged: number
          entry_new: number
          live_new: number
          new_postings: number
          remote_new: number
          week_start: string
        }[]
      }
      get_industry_correction_stats: {
        Args: { p_days?: number }
        Returns: {
          corrected: string
          corrections: number
          detected: string
          last_seen: string
        }[]
      }
      get_industry_detection_breakdown: {
        Args: { p_hours_back?: number }
        Returns: {
          final_confidence: string
          final_industry: string
        }[]
      }
      get_industry_detection_recent: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          detection_source: string
          final_confidence: string
          final_industry: string
          matched_skill_count: number
          server_score: number
        }[]
      }
      get_industry_detection_stats: {
        Args: { p_hours_back?: number }
        Returns: {
          avg_server_score: number
          confidence_by_industry: Json
          detection_sources: Json
          high_confidence_rate: number
          low_confidence_rate: number
          medium_confidence_rate: number
          server_ai_match_rate: number
          top_industries: Json
          total_detections: number
        }[]
      }
      get_industry_score_benchmark: {
        Args: {
          p_days_back?: number
          p_industry: string
          p_min_sample_size?: number
          p_score: number
        }
        Returns: {
          industry_avg: number
          percentile: number
          sample_size: number
        }[]
      }
      get_job_board_facets: { Args: Record<PropertyKey, never>; Returns: Json }
      get_job_board_facets_cached: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_layoff_partition: {
        Args: Record<PropertyKey, never>
        Returns: {
          lp_arm: string
          lp_cohort_from: string
          lp_cohort_to: string
          lp_computed_at: string
          lp_employers_n: number
          lp_events_30: number
          lp_filings_read_at: string
          lp_fills_30: number
          lp_gate_share_30: number
          lp_half_width_30: number
          lp_max_employer_share: number
          lp_max_employer_share_cap: number
          lp_max_half_width: number
          lp_max_rel_half_width: number
          lp_min_employers: number
          lp_min_events: number
          lp_min_fills: number
          lp_min_n: number
          lp_n_at_risk_30: number
          lp_newest_filing_event_date: string
          lp_reason: string
          lp_relist_rate_30: number
          lp_relists_30: number
          lp_separated: boolean
          lp_stale_hours: number
          lp_still_open_30: number
          lp_still_open_30_hi: number
          lp_still_open_30_lo: number
          lp_sufficient_30: boolean
          lp_sum_check_30: number
          lp_taken_down_30: number
          lp_warn_lag_n: number
          lp_warn_lag_p50_days: number
        }[]
      }
      get_lca_load_state: {
        Args: Record<PropertyKey, never>
        Returns: {
          ls_cells: number
          ls_coverage_from: string
          ls_coverage_to: string
          ls_filings: number
          ls_fiscal_quarter: string
          ls_loaded_at: string
          ls_max_spread: number
          ls_periods: number
          ls_published_on: string
          ls_source_file: string
          ls_tokens: number
          ls_wage_high: number
          ls_wage_low: number
        }[]
      }
      get_newest_companies: {
        Args: { p_limit?: number }
        Returns: {
          company: string
          company_token: string
          first_added: string
          open_roles: number
        }[]
      }
      get_ontario_posting_disclosures: {
        Args: { p_id: string }
        Returns: {
          od_ai_evidence: string
          od_canadian_experience_evidence: string
          od_id: string
          od_pay_basis: string
          od_pay_evidence: string
          od_read_at: string
          od_vacancy_evidence: string
        }[]
      }
      get_parse_failure_stats: {
        Args: { p_hours_back?: number }
        Returns: {
          common_errors: Json
          docx_failures: number
          pdf_failures: number
          recent_failures: Json
          spreadsheet_failures: number
          total_failures: number
        }[]
      }
      get_pay_transparency: { Args: Record<PropertyKey, never>; Returns: Json }
      get_payment_health: {
        Args: { p_hours_back?: number }
        Returns: {
          failed: number
          recent_failures: Json
          success_rate: number
          successful: number
          total_attempts: number
        }[]
      }
      get_public_scan_insights: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_purchased_content_by_email: {
        Args: { p_email: string }
        Returns: {
          created_at: string
          generated_content: Json
          id: string
          product_name: string
          product_type: string
          stripe_session_id: string
        }[]
      }
      get_purchased_content_by_session: {
        Args: { p_session_id: string }
        Returns: {
          created_at: string
          customer_email: string
          generated_content: Json
          id: string
          product_name: string
          product_type: string
        }[]
      }
      get_quiet_boards: {
        Args: { days?: number }
        Returns: {
          company_token: string
        }[]
      }
      get_rate_limit_stats: {
        Args: { p_hours_back?: number }
        Returns: {
          by_function: Json
          recent_limits: Json
          total_limited: number
          unique_ips: number
        }[]
      }
      get_real_score_distribution: {
        Args: { p_industry: string }
        Returns: {
          median: number
          n: number
          p25: number
          p75: number
        }[]
      }
      get_recent_heartbeats: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          function_name: string
          id: string
          response_time_ms: number
          status: string
          test_passed: boolean
        }[]
      }
      get_relisting_employers: {
        Args: { p_limit?: number }
        Returns: {
          board_median_per_title: number
          board_p90_per_title: number
          board_pool_n: number
          company: string
          company_token: string
          events_per_title: number
          first_relisted_at: string
          observed_days: number
          relist_events_floor: number
          relisted_titles: number
          window_days: number
          worst_title: string
          worst_title_events_floor: number
          worst_title_first_at: string
        }[]
      }
      get_repost_churn_companies: {
        Args: { p_limit?: number }
        Returns: {
          company: string
          company_token: string
          repost_events: number
          reposted_roles: number
          tracking_days: number
          worst_count: number
          worst_title: string
        }[]
      }
      get_repost_index: { Args: Record<PropertyKey, never>; Returns: Json }
      get_salary_benchmarks: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          currency: string
          median_annual_min: number
          n: number
        }[]
      }
      get_scan_credits: { Args: { p_email: string }; Returns: number }
      get_scan_geo_stats: {
        Args: { p_hours_back?: number }
        Returns: {
          country: string
          failed_scans: number
          failure_rate: number
          total_scans: number
        }[]
      }
      get_scan_health_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          avg_latency_last_hour: number
          issues: string[]
          last_heartbeat_status: string
          last_heartbeat_time: string
          last_successful_scan: string
          model_fallback_last_hour: number
          scans_last_hour: number
          status: string
          success_rate_last_hour: number
        }[]
      }
      get_scan_metrics_hourly: {
        Args: { p_hours_back?: number }
        Returns: {
          avg_duration_ms: number
          cache_hit_rate: number
          completed_scans: number
          failed_scans: number
          hour_bucket: string
          total_scans: number
        }[]
      }
      get_scan_success_rate: {
        Args: { p_hours_back?: number; p_scan_type?: string }
        Returns: {
          avg_duration_ms: number
          cache_hit_rate: number
          completed_scans: number
          failed_scans: number
          p50_duration_ms: number
          p95_duration_ms: number
          success_rate: number
          total_scans: number
          validation_errors: number
        }[]
      }
      get_scan_totals: { Args: Record<PropertyKey, never>; Returns: Json }
      get_search_quality: {
        Args: { p_days?: number }
        Returns: {
          clicks: number
          ctr: number
          ctr_at_5: number
          day: string
          rescued: number
          searches: number
          zero_rate: number
          zero_result: number
        }[]
      }
      get_similar_companies: {
        Args: { p_limit?: number; p_token: string }
        Returns: Json
      }
      get_size_segment_companies: {
        Args: { p_band: string; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      get_size_segments: { Args: Record<PropertyKey, never>; Returns: Json }
      get_stale_board_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_stalest_boards: {
        Args: {
          p_exclude?: string[]
          p_limit?: number
          p_min_age_hours?: number
        }
        Returns: {
          age_min: number
          live_rows: number
          newest_effective: string
          posting_rows: number
          stale_token: string
          stale_vendor: string
          stamped_at: string
        }[]
      }
      get_stats_cache: { Args: Record<PropertyKey, never>; Returns: Json }
      get_storage_footprint: {
        Args: Record<PropertyKey, never>
        Returns: {
          closures_bytes: number
          db_bytes: number
          postings_bytes: number
        }[]
      }
      get_takedowns_today: { Args: Record<PropertyKey, never>; Returns: number }
      get_temp_resume: {
        Args: { p_session_id: string }
        Returns: {
          job_description_text: string
          linkedin_text: string
          resume_text: string
        }[]
      }
      get_today_scan_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_top_search_misses: {
        Args: { p_days?: number; p_limit?: number }
        Returns: {
          clicks: number
          q: string
          searches: number
          zero_results: number
        }[]
      }
      get_transparency_cache: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_transparency_coverage: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_transparent_employers: { Args: { p_limit?: number }; Returns: Json }
      get_trending_categories: {
        Args: { p_watch_days?: number }
        Returns: {
          category: string
          last7: number
          prior7: number
          window_end: string
        }[]
      }
      get_trending_companies: {
        Args: { p_limit?: number }
        Returns: {
          company: string
          company_token: string
          open_roles: number
          recent: number
        }[]
      }
      get_user_score_trend: {
        Args: { p_email: string }
        Returns: {
          ats_score: number
          created_at: string
        }[]
      }
      get_visitor_error_history: {
        Args: { p_visitor_id: string }
        Returns: {
          error_types: string[]
          last_error_at: string
          recent_errors: number
          total_errors: number
        }[]
      }
      get_webhook_health: {
        Args: { p_hours_back?: number }
        Returns: {
          avg_processing_time_ms: number
          events_by_type: Json
          processed_successfully: number
          processing_failed: number
          recent_failures: Json
          success_rate: number
          total_received: number
        }[]
      }
      get_webhook_metrics_hourly: {
        Args: { p_hours_back?: number }
        Returns: {
          avg_processing_time_ms: number
          failed_webhooks: number
          hour_bucket: string
          success_rate: number
          successful_webhooks: number
          total_webhooks: number
        }[]
      }
      give_back_scan_day: {
        Args: { p_function: string; p_ip: string }
        Returns: boolean
      }
      increment_free_scan_count: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      job_alert_claim_batch: {
        Args: { p_limit: number }
        Returns: {
          ja_confirmed_at: string
          ja_email: string
          ja_id: string
          ja_label: string
          ja_locale: string
          ja_params: Json
          ja_prev_sent_at: string
        }[]
      }
      job_alert_prune_sent: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      job_board_anon_check: {
        Args: {
          p_address_cap: number
          p_bare?: boolean
          p_bucket: string
          p_build_cap: number
          p_country: string
          p_kind: string
          p_net?: string
          p_pass?: string
          p_pass_id?: string
          p_probe_cap: number
        }
        Returns: {
          cap_today: number
          country_rule: boolean
          enforcing: boolean
          is_allowed: boolean
          network_rule: boolean
          over_today: number
          pass_rule: boolean
          used_today: number
        }[]
      }
      layoff_board_names_mirror: {
        Args: { p_prune?: boolean; p_rows: Json; p_run_started_at?: string }
        Returns: {
          lb_pruned: number
          lb_total: number
          lb_upserted: number
        }[]
      }
      layoff_cron_key_matches: { Args: { p_key: string }; Returns: boolean }
      layoff_filings_upsert: {
        Args: { p_rows: Json }
        Returns: {
          lu_inserted: number
          lu_refused: number
          lu_refused_ids: string[]
          lu_refused_reasons: string[]
          lu_updated: number
        }[]
      }
      layoff_matches_rebuild: {
        Args: Record<PropertyKey, never>
        Returns: {
          lm_alias: number
          lm_exact_multitoken: number
          lm_filings: number
          lm_ms: number
          lm_refused_ambiguous: number
          lm_refused_rejected: number
          lm_refused_single: number
          lm_refused_state_gate: number
          lm_unmatched: number
        }[]
      }
      layoff_norm: { Args: { p_raw: string }; Returns: string }
      layoff_site_text: {
        Args: { p_city: string; p_site: string }
        Returns: string
      }
      layoff_warn_retire_unseen: {
        Args: {
          p_feed: string
          p_from: string
          p_seen: string[]
          p_state: string
          p_to: string
        }
        Returns: {
          lr_active: number
          lr_candidates: number
          lr_refused: boolean
          lr_retired: number
        }[]
      }
      load_category_anchors: {
        Args: {
          p_anchors_sha256?: string
          p_final?: boolean
          p_loo?: Json
          p_rows: Json
          p_version: string
        }
        Returns: number
      }
      log_alert_sent: {
        Args: {
          p_actual: number
          p_alert_type: string
          p_metric_name: string
          p_sent_to: string
          p_success: boolean
          p_threshold: number
        }
        Returns: string
      }
      log_delivery_step: {
        Args: {
          p_duration_ms?: number
          p_error?: string
          p_metadata?: Json
          p_step: string
          p_stripe_session_id: string
          p_success?: boolean
        }
        Returns: string
      }
      log_email_send: {
        Args: {
          p_email_type: string
          p_error_message?: string
          p_metadata?: Json
          p_recipient: string
          p_status?: string
          p_subject?: string
        }
        Returns: string
      }
      log_error_telemetry: {
        Args: {
          p_context?: Json
          p_error_code: string
          p_error_message?: string
          p_error_type: string
          p_function_name?: string
          p_http_status?: number
        }
        Returns: boolean
      }
      log_heartbeat_result: {
        Args: {
          p_checks_passed?: Json
          p_error_message?: string
          p_function_name: string
          p_metadata?: Json
          p_response_time_ms: number
          p_status: string
          p_test_passed: boolean
        }
        Returns: string
      }
      log_industry_correction:
        | {
            Args: {
              p_confidence?: string
              p_corrected: string
              p_detected: string
              p_source?: string
            }
            Returns: undefined
          }
        | {
            Args: {
              p_ai_suggested_industry?: string
              p_corrected_industry: string
              p_detection_source?: string
              p_ip_country?: string
              p_original_confidence?: string
              p_original_industry: string
              p_resume_text_length?: number
              p_server_signals?: string[]
              p_visitor_id?: string
            }
            Returns: string
          }
      log_industry_detection: {
        Args: {
          p_ai_suggested_industry?: string
          p_alternative_industries?: Json
          p_detection_duration_ms?: number
          p_detection_source?: string
          p_final_confidence?: string
          p_final_industry?: string
          p_ip_country?: string
          p_matched_context_patterns?: boolean
          p_matched_skill_count?: number
          p_matched_title_patterns?: string[]
          p_resume_text_length: number
          p_server_ai_match?: boolean
          p_server_ai_parent_match?: boolean
          p_server_confidence?: string
          p_server_industry?: string
          p_server_parent_industry?: string
          p_server_score?: number
          p_server_signals?: string[]
          p_server_sub_industry?: string
          p_visitor_id?: string
        }
        Returns: string
      }
      log_parse_failure: {
        Args: {
          p_error_code?: string
          p_error_message?: string
          p_file_size?: number
          p_file_type: string
          p_metadata?: Json
          p_visitor_id?: string
        }
        Returns: string
      }
      log_scan_metric: {
        Args: {
          p_ai_model?: string
          p_cache_hit?: boolean
          p_duration_ms?: number
          p_error_code?: string
          p_error_message?: string
          p_input_length?: number
          p_ip_country?: string
          p_metadata?: Json
          p_output_valid?: boolean
          p_response_score?: number
          p_scan_type?: string
          p_status?: string
          p_visitor_id?: string
        }
        Returns: string
      }
      log_seniority_correction: {
        Args: {
          p_corrected_level: string
          p_detected_level: string
          p_detected_years?: string
          p_industry?: string
          p_resume_text_length?: number
          p_visitor_id?: string
        }
        Returns: boolean
      }
      log_webhook_event: {
        Args: {
          p_error?: string
          p_event_id: string
          p_event_type: string
          p_payload?: Json
          p_processed?: boolean
          p_time_ms?: number
        }
        Returns: string
      }
      login_affiliate: {
        Args: { p_email: string; p_password: string }
        Returns: Json
      }
      logout_affiliate: { Args: { p_session_token: string }; Returns: boolean }
      mail_door_give: {
        Args: { p_bucket: string; p_door: string; p_window_minutes: number }
        Returns: boolean
      }
      mail_door_take: {
        Args: {
          p_bucket: string
          p_door: string
          p_max: number
          p_window_minutes: number
        }
        Returns: boolean
      }
      mail_lists_prune: { Args: { p_now?: string }; Returns: Json }
      market_pulse_claim_batch: {
        Args: { p_limit: number; p_now?: string }
        Returns: {
          cl_confirmed_at: string
          cl_email: string
          cl_industry: string
          cl_last_score: number
          cl_prev_sent_at: string
        }[]
      }
      market_pulse_confirm: {
        Args: { p_token_hash: string }
        Returns: {
          cf_confirmed: boolean
          cf_reason: string
        }[]
      }
      market_pulse_confirm_unsent: {
        Args: { p_email: string; p_token_hash: string }
        Returns: boolean
      }
      market_pulse_request_confirm: {
        Args: {
          p_email: string
          p_industry: string
          p_net: string
          p_score: number
          p_token_hash: string
        }
        Returns: {
          pc_reason: string
          pc_send: boolean
        }[]
      }
      mcp_allowance_alert_claim: {
        Args: { p_cap: number; p_share: string; p_used: number }
        Returns: boolean
      }
      mcp_anon_check: {
        Args: { p_global_cap: number; p_ip_cap: number; p_ip_hash: string }
        Returns: {
          allowed: boolean
          global_cap: number
          global_used: number
          ip_cap: number
          ip_used: number
        }[]
      }
      mcp_anon_check_v2: {
        Args: {
          p_bucket: string
          p_bucket_cap: number
          p_global_bucket: string
          p_global_cap: number
          p_minute_cap?: number
          p_overall_bucket?: string
          p_overall_cap?: number
          p_overall_minute_cap?: number
        }
        Returns: {
          allowed: boolean
          bucket_cap: number
          bucket_used: number
          minute_cap: number
          minute_used: number
          overall_cap: number
          overall_used: number
          refused_by: string
          share_cap: number
          share_used: number
        }[]
      }
      mcp_anon_refund: {
        Args: {
          p_bucket: string
          p_global_bucket: string
          p_max?: number
          p_overall: boolean
          p_overall_bucket?: string
        }
        Returns: boolean
      }
      mcp_connector_report: {
        Args: { p_days?: number }
        Returns: {
          calls: number
          cap: number
          host: string
          kind: string
          outcome: string
          report_day: string
          surface: string
          tool: string
        }[]
      }
      mcp_count_call: {
        Args: {
          p_host: string
          p_outcome: string
          p_surface: string
          p_tool: string
        }
        Returns: undefined
      }
      mcp_free_key_leads: {
        Args: { p_days?: number }
        Returns: {
          busy_days: number
          daily_quota: number
          key_id: string
          key_prefix: string
          max_day_calls: number
        }[]
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      normalize_close_title: { Args: { p_title: string }; Returns: string }
      oflc_lca_wages_load: {
        Args: { p_prune?: boolean; p_rows: Json; p_run_started_at: string }
        Returns: {
          lo_pruned: number
          lo_tokens: number
          lo_total: number
          lo_upserted: number
        }[]
      }
      one_click_vendors: { Args: Record<PropertyKey, never>; Returns: string[] }
      payment_revoke: {
        Args: {
          p_credits?: number
          p_email?: string
          p_paid_at?: string
          p_payment_intent_id: string
          p_period_end?: string
          p_period_start?: string
          p_product_type?: string
          p_reason: string
          p_stripe_event_id?: string
          p_stripe_session_id?: string
          p_subscription_id?: string
          p_user_id?: string
        }
        Returns: Json
      }
      payment_revoke_credits: {
        Args: { p_credits: number; p_email: string; p_session_hash?: string }
        Returns: number
      }
      posting_truth: {
        Args: { p_ids: string[] }
        Returns: {
          pt_aged_at: string
          pt_board_known: boolean
          pt_bucket: string
          pt_capped: boolean
          pt_closed_at: string
          pt_closures: number
          pt_company: string
          pt_has_closure: boolean
          pt_id: string
          pt_in_window: boolean
          pt_listed: boolean
          pt_missing_since: string
          pt_posted_at: string
          pt_read_at: string
          pt_read_state: string
          pt_row_found: boolean
          pt_seen_gone_at: string
          pt_source: string
          pt_title: string
          pt_token: string
          pt_untrusted_gone_at: string
          pt_untrusted_kind: string
        }[]
      }
      privacy_retention_nightly: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pro_entitlement_rows: {
        Args: { p_user_id: string }
        Returns: {
          bound: boolean
          current_period_end: string
          status: string
          tier: string
        }[]
      }
      product_delivery_health: {
        Args: { p_hours?: number }
        Returns: {
          exhausted: number
          last_at: string
          n: number
          status: string
          stuck: number
        }[]
      }
      promote_category: {
        Args: {
          p_basis: string
          p_key: string
          p_limit?: number
          p_target: string
        }
        Returns: number
      }
      queue_wrapper_exposure: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      rate_budget_state: {
        Args: { p_function?: string; p_ip: string; p_window_minutes?: number }
        Returns: {
          budget_used: number
          function_used: number
          oldest_window: string
        }[]
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      reconcile_cron_key_matches: { Args: { p_key: string }; Returns: boolean }
      reconcile_stripe_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      record_affiliate_conversion: {
        Args: {
          p_commission_override?: number
          p_product_name: string
          p_referral_code: string
          p_sale_amount: number
          p_stripe_session_id: string
        }
        Returns: boolean
      }
      record_board_pool_sample: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      record_checkout_start: {
        Args: {
          p_amount_cents?: number
          p_checkout_function: string
          p_currency?: string
          p_metadata?: Json
          p_mode?: string
          p_origin_path?: string
          p_product_id?: string
          p_product_type: string
          p_stripe_session_id: string
          p_visitor_id?: string
        }
        Returns: boolean
      }
      record_scan_feedback: {
        Args: {
          p_ats_score?: number
          p_feedback_text?: string
          p_had_job_description?: boolean
          p_industry?: string
          p_rating?: boolean
          p_resume_word_count?: number
          p_visitor_id?: string
        }
        Returns: boolean
      }
      record_scan_outcome: {
        Args: { p_ip: string; p_outcome: string; p_report_id: string }
        Returns: boolean
      }
      record_tenant_wall: {
        Args: {
          p_token: string
          p_vendor: string
          p_walled: boolean
          p_walls?: string[]
        }
        Returns: undefined
      }
      refresh_closure_population: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_explore_cache: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_explore_role_rows: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_ghost_stats: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_headline_open: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_job_board_facets: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_job_board_stats: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_jobs_live_aggregates: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_layoff_partition: {
        Args: Record<PropertyKey, never>
        Returns: {
          lw_arm: string
          lw_employers_n: number
          lw_insufficient_reason: string
          lw_ms: number
          lw_n_at_risk_30: number
          lw_still_open_30: number
          lw_sufficient_30: boolean
          lw_taken_down_30: number
        }[]
      }
      refresh_recency_ladder: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_stats_cache: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_transparency_cache: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refund_writing_tools: {
        Args: { p_use_ids: string[]; p_user_id: string }
        Returns: number
      }
      register_affiliate: {
        Args: { p_email: string; p_password: string }
        Returns: Json
      }
      release_delivery_lease: {
        Args: { p_lease_token: string; p_stripe_session_id: string }
        Returns: boolean
      }
      release_scan_slot: { Args: { p_id: string }; Returns: undefined }
      repair_oracle_subsite_duplicates: {
        Args: { p_max_rows?: number; p_restart?: boolean }
        Returns: Json
      }
      request_client_address: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      revert_category: {
        Args: { p_basis: string; p_key: string; p_target?: string }
        Returns: number
      }
      roll_up_and_prune_closures: {
        Args: { p_keep_days?: number }
        Returns: {
          months_rolled: number
          rows_pruned: number
        }[]
      }
      roll_up_and_prune_exits: {
        Args: { p_keep_days?: number }
        Returns: {
          months_rolled: number
          rows_pruned: number
        }[]
      }
      roll_up_and_prune_layoff_filings: {
        Args: { p_keep_days?: number }
        Returns: {
          lr_filings_pruned: number
          lr_log_rows_pruned: number
          lr_months_rolled: number
        }[]
      }
      roll_up_and_prune_search_demand: {
        Args: { p_keep_days?: number }
        Returns: {
          clicks_pruned: number
          events_pruned: number
          rows_rolled: number
        }[]
      }
      roll_up_and_prune_search_demand_for_caller: {
        Args: { p_caller: string; p_keep_days?: number }
        Returns: {
          events_pruned: number
          rows_rolled: number
        }[]
      }
      save_free_scan_lead: {
        Args: { p_ats_score?: number; p_email: string; p_industry?: string }
        Returns: boolean
      }
      save_purchased_content: {
        Args: {
          p_customer_email: string
          p_generated_content: Json
          p_product_name: string
          p_product_type: string
          p_stripe_session_id: string
        }
        Returns: string
      }
      scan_credit_account_grants: { Args: { p_user_id: string }; Returns: Json }
      scan_credit_balance: {
        Args: {
          p_email?: string
          p_session_hashes?: string[]
          p_user_id?: string
        }
        Returns: number
      }
      scan_credit_grant_claim: {
        Args: { p_session_hashes: string[]; p_user_id: string }
        Returns: number
      }
      scan_credit_grant_record: {
        Args: {
          p_credits_bought: number
          p_email: string
          p_product_type: string
          p_session_hash: string
        }
        Returns: boolean
      }
      scan_credit_grants_bought: {
        Args: { p_session_hashes: string[] }
        Returns: number
      }
      scan_credit_redeem: {
        Args: { p_email: string; p_session_hash?: string; p_user_id?: string }
        Returns: boolean
      }
      scan_credit_refund: {
        Args: { p_email: string; p_session_hash?: string }
        Returns: boolean
      }
      scan_industry_known: { Args: { p_label: string }; Returns: boolean }
      scrub_emails: { Args: { p_text: string }; Returns: string }
      search_digest_claim_batch: {
        Args: { p_limit: number }
        Returns: {
          sd_cadence: string
          sd_fit_threshold: number
          sd_id: string
          sd_name: string
          sd_params: Json
          sd_prev_attempted_at: string
          sd_prev_sent_at: string
          sd_user_id: string
        }[]
      }
      search_digest_record_sent: {
        Args: { p_posting_ids: string[]; p_search_id: string }
        Returns: number
      }
      search_jobs: {
        Args: {
          p_category?: string
          p_companies?: string[]
          p_country?: string
          p_department?: string
          p_employment_type?: string
          p_exclude_agencies?: boolean
          p_experience?: string[]
          p_fresh_cutoff: string
          p_include_unstated?: boolean
          p_limit?: number
          p_location?: string
          p_max_age_days?: number
          p_max_years?: number
          p_offset?: number
          p_pay_basis?: string
          p_pay_stated?: boolean
          p_posted_after?: string
          p_q: string
          p_remote?: boolean
          p_salary_ceiling?: number
          p_salary_floor?: number
          p_sources?: string[]
          p_title_only?: boolean
          p_work_mode?: string
        }
        Returns: {
          agency: boolean
          apply_url: string
          category: string
          company: string
          company_token: string
          country: string
          department: string
          employment_type: string
          experience_band: string
          id: string
          last_seen: string
          location: string
          min_years: number
          posted_at: string
          related_rows: number
          remote: boolean
          salary: string
          salary_currency: string
          salary_max_annual: number
          salary_min_annual: number
          salary_period: string
          snippet: string
          source: string
          title: string
          title_match: boolean
          total_rows: number
          work_mode: string
        }[]
      }
      search_jobs_semantic: {
        Args: { p_embedding: string; p_limit?: number; p_max_distance?: number }
        Returns: {
          apply_url: string
          category: string
          company: string
          company_token: string
          department: string
          experience_band: string
          id: string
          last_seen: string
          location: string
          min_years: number
          posted_at: string
          remote: boolean
          salary: string
          salary_currency: string
          salary_max_annual: number
          salary_min_annual: number
          salary_period: string
          similarity: number
          source: string
          title: string
          work_mode: string
        }[]
      }
      shortlist_decide: {
        Args: { p_action: string; p_candidate_id: string; p_reason?: string }
        Returns: Json
      }
      shortlist_delete_candidate: {
        Args: { p_candidate_id: string }
        Returns: Json
      }
      shortlist_delete_role: { Args: { p_role_id: string }; Returns: Json }
      shortlist_purge_expired: { Args: { p_now?: string }; Returns: Json }
      should_generate_weekly_report: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      should_send_alert: {
        Args: {
          p_alert_type: string
          p_cooldown_minutes?: number
          p_metric_name: string
        }
        Returns: boolean
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      snapshot_company_counts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      snapshot_company_dim_counts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      store_cached_response: {
        Args: {
          p_cache_key: string
          p_function_name: string
          p_response: Json
          p_ttl_hours?: number
        }
        Returns: boolean
      }
      store_temp_resume:
        | { Args: { p_linkedin?: string; p_resume: string }; Returns: string }
        | {
            Args: {
              p_job_description?: string
              p_linkedin?: string
              p_resume: string
            }
            Returns: string
          }
      strip_resume_keys: { Args: { p: Json }; Returns: Json }
      take_delivery_lease: {
        Args: {
          p_email?: string
          p_minutes?: number
          p_product_type?: string
          p_seen_status: string
          p_stripe_session_id: string
        }
        Returns: string
      }
      take_delivery_lease_status: {
        Args: {
          p_email?: string
          p_minutes?: number
          p_product_type?: string
          p_seen_status: string
          p_stripe_session_id: string
        }
        Returns: {
          refusal: string
          token: string
        }[]
      }
      take_writing_tools: {
        Args: {
          p_per_day: number
          p_per_month: number
          p_tier: string
          p_tools: string[]
          p_user_id: string
        }
        Returns: Json
      }
      track_ab_event: {
        Args: {
          p_event_type: string
          p_metadata?: Json
          p_test_name: string
          p_variant: string
          p_visitor_id: string
        }
        Returns: boolean
      }
      track_ab_event_optimized: {
        Args: {
          p_client_ip?: string
          p_event_type: string
          p_max_requests?: number
          p_metadata?: Json
          p_test_name: string
          p_variant: string
          p_visitor_id: string
          p_window_minutes?: number
        }
        Returns: Json
      }
      track_affiliate_click: {
        Args: {
          p_ip_hash?: string
          p_referral_code: string
          p_referrer?: string
          p_user_agent?: string
        }
        Returns: boolean
      }
      undate_served_tracker_rows: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      update_delivery_retry: {
        Args: {
          p_error?: string
          p_id: string
          p_increment_retry?: boolean
          p_lease_token?: string
          p_status: string
        }
        Returns: boolean
      }
      use_scan_credit: { Args: { p_email: string }; Returns: boolean }
      v1_withheld_company_tokens: {
        Args: { p_sources: string[] }
        Returns: Json
      }
      workday_site_is_own_employer: {
        Args: { p_token: string }
        Returns: boolean
      }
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
  public: {
    Enums: {},
  },
} as const
