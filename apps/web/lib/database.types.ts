export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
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
      agent_codes: {
        Row: {
          agent_wallet: string
          created_at: string
          discount_code: string
          id: string
          shop_id: string
          shopify_discount_id: string | null
        }
        Insert: {
          agent_wallet: string
          created_at?: string
          discount_code: string
          id?: string
          shop_id: string
          shopify_discount_id?: string | null
        }
        Update: {
          agent_wallet?: string
          created_at?: string
          discount_code?: string
          id?: string
          shop_id?: string
          shopify_discount_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_codes_agent_wallet_fkey"
            columns: ["agent_wallet"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["wallet"]
          },
          {
            foreignKeyName: "agent_codes_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_nonces: {
        Row: {
          expires_at: string
          nonce: string
          wallet: string
        }
        Insert: {
          expires_at: string
          nonce: string
          wallet: string
        }
        Update: {
          expires_at?: string
          nonce?: string
          wallet?: string
        }
        Relationships: []
      }
      agents: {
        Row: {
          created_at: string
          registered_tx: string | null
          wallet: string
        }
        Insert: {
          created_at?: string
          registered_tx?: string | null
          wallet: string
        }
        Update: {
          created_at?: string
          registered_tx?: string | null
          wallet?: string
        }
        Relationships: []
      }
      clicks: {
        Row: {
          at: string
          id: number
          token: string
        }
        Insert: {
          at?: string
          id?: never
          token: string
        }
        Update: {
          at?: string
          id?: never
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "clicks_token_fkey"
            columns: ["token"]
            isOneToOne: false
            referencedRelation: "links"
            referencedColumns: ["token"]
          },
        ]
      }
      commissions: {
        Row: {
          agent_wallet: string
          amount_units: number
          cancel_tx: string | null
          created_at: string
          lock_tx: string | null
          order_ref: string
          release_tx: string | null
          shop_id: string
          shopify_order_id: string
          status: string
          subtotal_units: number
          unlock_ts: string | null
        }
        Insert: {
          agent_wallet: string
          amount_units: number
          cancel_tx?: string | null
          created_at?: string
          lock_tx?: string | null
          order_ref: string
          release_tx?: string | null
          shop_id: string
          shopify_order_id: string
          status: string
          subtotal_units: number
          unlock_ts?: string | null
        }
        Update: {
          agent_wallet?: string
          amount_units?: number
          cancel_tx?: string | null
          created_at?: string
          lock_tx?: string | null
          order_ref?: string
          release_tx?: string | null
          shop_id?: string
          shopify_order_id?: string
          status?: string
          subtotal_units?: number
          unlock_ts?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commissions_agent_wallet_fkey"
            columns: ["agent_wallet"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["wallet"]
          },
          {
            foreignKeyName: "commissions_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      links: {
        Row: {
          agent_wallet: string
          created_at: string
          product_id: string
          token: string
        }
        Insert: {
          agent_wallet: string
          created_at?: string
          product_id: string
          token: string
        }
        Update: {
          agent_wallet?: string
          created_at?: string
          product_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "links_agent_wallet_fkey"
            columns: ["agent_wallet"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["wallet"]
          },
          {
            foreignKeyName: "links_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          ai_summary: string | null
          created_at: string
          description: string | null
          handle: string | null
          id: string
          image_url: string | null
          price_cents: number | null
          search: unknown
          shop_id: string
          shopify_product_id: string
          tags: string[]
          title: string
        }
        Insert: {
          active?: boolean
          ai_summary?: string | null
          created_at?: string
          description?: string | null
          handle?: string | null
          id?: string
          image_url?: string | null
          price_cents?: number | null
          search?: unknown
          shop_id: string
          shopify_product_id: string
          tags?: string[]
          title: string
        }
        Update: {
          active?: boolean
          ai_summary?: string | null
          created_at?: string
          description?: string | null
          handle?: string | null
          id?: string
          image_url?: string | null
          price_cents?: number | null
          search?: unknown
          shop_id?: string
          shopify_product_id?: string
          tags?: string[]
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shops: {
        Row: {
          authority: string
          buyer_discount_pct: number
          created_at: string
          id: string
          shop_domain: string
          shopify_token: string | null
          webhook_secret: string | null
        }
        Insert: {
          authority: string
          buyer_discount_pct?: number
          created_at?: string
          id?: string
          shop_domain: string
          shopify_token?: string | null
          webhook_secret?: string | null
        }
        Update: {
          authority?: string
          buyer_discount_pct?: number
          created_at?: string
          id?: string
          shop_domain?: string
          shopify_token?: string | null
          webhook_secret?: string | null
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          id: string
          received_at: string
          topic: string
        }
        Insert: {
          id: string
          received_at?: string
          topic: string
        }
        Update: {
          id?: string
          received_at?: string
          topic?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      product_search_document: {
        Args: { p_ai_summary: string; p_tags: string[]; p_title: string }
        Returns: unknown
      }
      search_products: {
        Args: { lim?: number; max_price_cents?: number; q: string }
        Returns: {
          handle: string
          image_url: string
          price_cents: number
          product_id: string
          rank: number
          shop_authority: string
          shop_clicks: number
          shop_domain: string
          shop_id: string
          title: string
        }[]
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

