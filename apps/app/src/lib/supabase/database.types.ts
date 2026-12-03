
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "categories": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"sort_order": number,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"sort_order": number,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"dismissed_merges": {
                  Row: {
                    "created_at": string,"link_item_id": string,"shot_item_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"link_item_id": string,"shot_item_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"link_item_id"?: string,"shot_item_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "dismissed_merges_link_item_id_user_id_fkey"
      columns: ["link_item_id","user_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "dismissed_merges_shot_item_id_user_id_fkey"
      columns: ["shot_item_id","user_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "dismissed_merges_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"item_shots": {
                  Row: {
                    "created_at": string,"id": string,"item_id": string,"ocr_text": string | null,"sort_order": number,"storage_path": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"item_id": string,"ocr_text"?: string | null,"sort_order": number,"storage_path": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"item_id"?: string,"ocr_text"?: string | null,"sort_order"?: number,"storage_path"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_shots_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    }
                  ]
                },"items": {
                  Row: {
                    "category_id": string | null,"created_at": string,"deleted_at": string | null,"done_at": string | null,"id": string,"is_closed": boolean,"is_done": boolean,"last_viewed_at": string,"memo": string | null,"ocr_text": string | null,"og_image_url": string | null,"og_title_suggestion": string | null,"platform": string | null,"status": string,"title": string | null,"updated_at": string,"url": string | null,"url_raw": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"done_at"?: string | null,"id"?: string,"is_closed"?: boolean,"is_done"?: boolean,"last_viewed_at"?: string,"memo"?: string | null,"ocr_text"?: string | null,"og_image_url"?: string | null,"og_title_suggestion"?: string | null,"platform"?: string | null,"status"?: string,"title"?: string | null,"updated_at"?: string,"url"?: string | null,"url_raw"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "category_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"done_at"?: string | null,"id"?: string,"is_closed"?: boolean,"is_done"?: boolean,"last_viewed_at"?: string,"memo"?: string | null,"ocr_text"?: string | null,"og_image_url"?: string | null,"og_title_suggestion"?: string | null,"platform"?: string | null,"status"?: string,"title"?: string | null,"updated_at"?: string,"url"?: string | null,"url_raw"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "items_category_id_user_id_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "items_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"note_activities": {
                  Row: {
                    "actor_id": string,"created_at": string,"id": string,"note_id": string,"payload": Json | null,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"created_at"?: string,"id"?: string,"note_id": string,"payload"?: Json | null,"type": string
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"id"?: string,"note_id"?: string,"payload"?: Json | null,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_activities_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_activities_note_id_fkey"
      columns: ["note_id"]
isOneToOne: false
      referencedRelation: "notes"
      referencedColumns: ["id"]
    }
                  ]
                },"note_comments": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"note_item_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"note_item_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"note_item_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_comments_note_item_id_fkey"
      columns: ["note_item_id"]
isOneToOne: false
      referencedRelation: "note_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_comments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"note_invites": {
                  Row: {
                    "created_at": string,"created_by": string | null,"expires_at": string,"id": string,"note_id": string,"revoked": boolean,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at": string,"id"?: string,"note_id": string,"revoked"?: boolean,"token": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"note_id"?: string,"revoked"?: boolean,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_invites_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_invites_note_id_fkey"
      columns: ["note_id"]
isOneToOne: false
      referencedRelation: "notes"
      referencedColumns: ["id"]
    }
                  ]
                },"note_item_likes": {
                  Row: {
                    "created_at": string,"note_item_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"note_item_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"note_item_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_item_likes_note_item_id_fkey"
      columns: ["note_item_id"]
isOneToOne: false
      referencedRelation: "note_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_item_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"note_item_shots": {
                  Row: {
                    "added_by": string,"created_at": string,"id": string,"note_id": string,"note_item_id": string,"sort_order": number,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string,"created_at"?: string,"id"?: string,"note_id": string,"note_item_id": string,"sort_order"?: number,"storage_path": string
                  }
                  Update: {
                    "added_by"?: string,"created_at"?: string,"id"?: string,"note_id"?: string,"note_item_id"?: string,"sort_order"?: number,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_item_shots_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_item_shots_note_id_fkey"
      columns: ["note_id"]
isOneToOne: false
      referencedRelation: "notes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_item_shots_note_item_id_fkey"
      columns: ["note_item_id"]
isOneToOne: false
      referencedRelation: "note_items"
      referencedColumns: ["id"]
    }
                  ]
                },"note_items": {
                  Row: {
                    "added_by": string,"category_name": string | null,"created_at": string,"id": string,"note_id": string,"platform": string | null,"source_item_id": string | null,"title": string,"updated_at": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by": string,"category_name"?: string | null,"created_at"?: string,"id"?: string,"note_id": string,"platform"?: string | null,"source_item_id"?: string | null,"title": string,"updated_at"?: string,"url"?: string | null
                  }
                  Update: {
                    "added_by"?: string,"category_name"?: string | null,"created_at"?: string,"id"?: string,"note_id"?: string,"platform"?: string | null,"source_item_id"?: string | null,"title"?: string,"updated_at"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_items_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_items_note_id_fkey"
      columns: ["note_id"]
isOneToOne: false
      referencedRelation: "notes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_items_source_item_id_fkey"
      columns: ["source_item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    }
                  ]
                },"note_members": {
                  Row: {
                    "joined_at": string,"note_id": string,"push_enabled": boolean,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "joined_at"?: string,"note_id": string,"push_enabled"?: boolean,"role": string,"user_id": string
                  }
                  Update: {
                    "joined_at"?: string,"note_id"?: string,"push_enabled"?: boolean,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_members_note_id_fkey"
      columns: ["note_id"]
isOneToOne: false
      referencedRelation: "notes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"note_push_state": {
                  Row: {
                    "last_activity_at": string,"last_sent_at": string,"note_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "last_activity_at": string,"last_sent_at": string,"note_id": string,"user_id": string
                  }
                  Update: {
                    "last_activity_at"?: string,"last_sent_at"?: string,"note_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "note_push_state_note_id_fkey"
      columns: ["note_id"]
isOneToOne: false
      referencedRelation: "notes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "note_push_state_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notes": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"id": string,"memo": string,"memo_updated_at": string | null,"memo_updated_by": string | null,"owner_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"memo"?: string,"memo_updated_at"?: string | null,"memo_updated_by"?: string | null,"owner_id": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"memo"?: string,"memo_updated_at"?: string | null,"memo_updated_by"?: string | null,"owner_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notes_memo_updated_by_fkey"
      columns: ["memo_updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notes_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_color": string,"created_at": string,"display_name": string,"id": string,"notify_input_guide": boolean,"notify_note_activity": boolean,"notify_reminders": boolean,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_color": string,"created_at"?: string,"display_name": string,"id": string,"notify_input_guide"?: boolean,"notify_note_activity"?: boolean,"notify_reminders"?: boolean,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_color"?: string,"created_at"?: string,"display_name"?: string,"id"?: string,"notify_input_guide"?: boolean,"notify_note_activity"?: boolean,"notify_reminders"?: boolean,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_tokens": {
                  Row: {
                    "auth": string | null,"created_at": string,"p256dh": string | null,"platform": string,"token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth"?: string | null,"created_at"?: string,"p256dh"?: string | null,"platform": string,"token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "auth"?: string | null,"created_at"?: string,"p256dh"?: string | null,"platform"?: string,"token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reminder_deliveries": {
                  Row: {
                    "created_at": string,"fire_at": string,"id": string,"item_id": string | null,"reason": string | null,"reminder_id": string | null,"sent_at": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"fire_at": string,"id"?: string,"item_id"?: string | null,"reason"?: string | null,"reminder_id"?: string | null,"sent_at"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"fire_at"?: string,"id"?: string,"item_id"?: string | null,"reason"?: string | null,"reminder_id"?: string | null,"sent_at"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_deliveries_reminder_id_fkey"
      columns: ["reminder_id"]
isOneToOne: false
      referencedRelation: "reminders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminder_deliveries_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reminders": {
                  Row: {
                    "anchor_date": string | null,"created_at": string,"enabled": boolean,"every_days": number | null,"fired": boolean,"id": string,"item_id": string,"lead_days": number | null,"next_fire_at": string,"target_date": string | null,"type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anchor_date"?: string | null,"created_at"?: string,"enabled"?: boolean,"every_days"?: number | null,"fired"?: boolean,"id"?: string,"item_id": string,"lead_days"?: number | null,"next_fire_at": string,"target_date"?: string | null,"type": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "anchor_date"?: string | null,"created_at"?: string,"enabled"?: boolean,"every_days"?: number | null,"fired"?: boolean,"id"?: string,"item_id"?: string,"lead_days"?: number | null,"next_fire_at"?: string,"target_date"?: string | null,"type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_item_id_user_id_fkey"
      columns: ["item_id","user_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "reminders_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invite":
{ Args: { "token": string }; Returns: string
                           },
"claim_due_reminders":
{ Args: { "max_count"?: number }; Returns: {
              "delivery_id": string,"every_days": number,"fire_at": string,"item_id": string,"item_title": string,"lead_days": number,"reminder_type": string,"target_date": string,"user_id": string
            }[]
                           },
"claim_note_pushes":
{ Args: { "window_minutes"?: number }; Returns: {
              "activity_count": number,"actor_names": (string)[],"last_title": string,"last_type": string,"note_id": string,"note_title": string,"user_id": string
            }[]
                           },
"create_invite":
{ Args: { "note_id": string }; Returns: {
              "expires_at": string,"token": string
            }[]
                           },
"invite_info":
{ Args: { "token": string }; Returns: {
              "member_count": number,"note_id": string,"note_title": string,"owner_name": string,"status": string
            }[]
                           },
"is_note_member":
{ Args: { "p_note_id": string }; Returns: boolean
                           },
"is_note_owner":
{ Args: { "p_note_id": string }; Returns: boolean
                           },
"merge_items":
{ Args: { "link_item_id": string,"shot_ids": (string)[],"shot_item_id": string }; Returns: {
              "category_id": string | null,
"created_at": string,
"deleted_at": string | null,
"done_at": string | null,
"id": string,
"is_closed": boolean,
"is_done": boolean,
"last_viewed_at": string,
"memo": string | null,
"ocr_text": string | null,
"og_image_url": string | null,
"og_title_suggestion": string | null,
"platform": string | null,
"status": string,
"title": string | null,
"updated_at": string,
"url": string | null,
"url_raw": string | null,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "items"
        isOneToOne: true
        isSetofReturn: false
      } },
"note_shot_path_allowed":
{ Args: { "p_adder": boolean,"p_name": string }; Returns: boolean
                           },
"my_notes":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"item_count": number,"last_activity": Json,"last_activity_at": string,"member_count": number,"members": Json,"my_role": string,"title": string
            }[]
                           },
"note_activity_log":
{ Args: { "p_actor": string,"p_note_id": string,"p_payload": Json,"p_type": string }; Returns: undefined
                           },
"note_id_of_item":
{ Args: { "p_note_item_id": string }; Returns: string
                           },
"prepare_account_deletion":
{ Args: { "p_user": string }; Returns: Json
                           },
"recalc_reminders":
{ Args: { "p_at": string,"p_new_tz": string,"p_old_tz": string,"p_user": string }; Returns: number
                           },
"reminder_local_9am":
{ Args: { "d": string,"tz": string }; Returns: string
                           },
"reminder_next_repeat":
{ Args: { "after": string,"anchor": string,"every_days": number,"tz": string }; Returns: string
                           },
"reminder_plan":
{ Args: { "p_at": string,"p_every": number,"p_lead": number,"p_target": string,"p_type": string,"p_tz": string }; Returns: Record<string, unknown>
                           },
"reminder_repeat_at":
{ Args: { "anchor": string,"every_days": number,"k": number,"tz": string }; Returns: string
                           },
"reorder_categories":
{ Args: { "ids": (string)[] }; Returns: undefined
                           },
"run_dispatch":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"search":
{ Args: { "category_id"?: string,"done_only"?: boolean,"has_reminder"?: boolean,"limit"?: number,"offset"?: number,"q": string }; Returns: {
              "created_at": string,"id": string,"kind": string,"matched_field": string,"note_id": string,"note_title": string,"title": string
            }[]
                           },
"set_reminder":
{ Args: { "every_days"?: number,"item_id": string,"lead_days"?: number,"target_date"?: string,"type": string }; Returns: {
              "anchor_date": string | null,
"created_at": string,
"enabled": boolean,
"every_days": number | null,
"fired": boolean,
"id": string,
"item_id": string,
"lead_days": number | null,
"next_fire_at": string,
"target_date": string | null,
"type": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "reminders"
        isOneToOne: true
        isSetofReturn: false
      } },
"shares_note_with":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"transfer_ownership":
{ Args: { "new_owner_id": string,"note_id": string }; Returns: undefined
                           },
"update_note_memo":
{ Args: { "base_updated_at": string,"memo": string,"note_id": string }; Returns: {
              "conflict": boolean,"previous_by_name": string,"saved_at": string,"saved_by": string,"saved_by_name": string,"saved_memo": string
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
