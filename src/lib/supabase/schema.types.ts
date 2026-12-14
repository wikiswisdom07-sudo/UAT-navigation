export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type PublicationStatus = 'draft' | 'published' | 'archived';
export type VerificationStatus =
  | 'unverified'
  | 'pending_review'
  | 'verified'
  | 'needs_correction';
export type AdminRole = 'super_admin' | 'campus_mapper' | 'reviewer';
export type EntranceAccessType = 'public' | 'restricted';
export type DataCollectionMethod =
  | 'manual_entry'
  | 'field_gps'
  | 'campus_plan'
  | 'parent_building_inherited';
export type PhotoType = 'exterior' | 'entrance' | 'interior' | 'landmark' | 'signage';
export type PhotoStatus = 'draft' | 'published' | 'archived';

export interface Database {
  public: {
    Tables: {
      campuses: {
        Row: {
          id: string;
          name: string;
          slug: string;
          university_name: string;
          description: string | null;
          address: string | null;
          center_lat: number | null;
          center_lng: number | null;
          boundary_geojson: Json | null;
          publication_status: PublicationStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          university_name: string;
          description?: string | null;
          address?: string | null;
          center_lat?: number | null;
          center_lng?: number | null;
          boundary_geojson?: Json | null;
          publication_status?: PublicationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          university_name?: string;
          description?: string | null;
          address?: string | null;
          center_lat?: number | null;
          center_lng?: number | null;
          boundary_geojson?: Json | null;
          publication_status?: PublicationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      faculties: {
        Row: {
          id: string;
          campus_id: string;
          name: string;
          abbreviation: string | null;
          description: string | null;
          publication_status: PublicationStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          name: string;
          abbreviation?: string | null;
          description?: string | null;
          publication_status?: PublicationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          name?: string;
          abbreviation?: string | null;
          description?: string | null;
          publication_status?: PublicationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      departments: {
        Row: {
          id: string;
          campus_id: string;
          faculty_id: string;
          name: string;
          abbreviation: string | null;
          description: string | null;
          publication_status: PublicationStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          faculty_id: string;
          name: string;
          abbreviation?: string | null;
          description?: string | null;
          publication_status?: PublicationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          faculty_id?: string;
          name?: string;
          abbreviation?: string | null;
          description?: string | null;
          publication_status?: PublicationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      location_categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
          icon_identifier: string;
          description: string | null;
          display_order: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          icon_identifier?: string;
          description?: string | null;
          display_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          icon_identifier?: string;
          description?: string | null;
          display_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      campus_locations: {
        Row: {
          id: string;
          campus_id: string;
          category_id: string;
          faculty_id: string | null;
          department_id: string | null;
          parent_location_id: string | null;
          name: string;
          slug: string;
          alt_names: string[];
          description: string | null;
          latitude: number | null;
          longitude: number | null;
          footprint_geojson: Json | null;
          floor_info: string | null;
          room_number: string | null;
          entrance_instructions: string | null;
          accessibility_notes: string | null;
          opening_hours: string | null;
          public_contact: string | null;
          survey_accuracy_meters: number | null;
          collection_method: DataCollectionMethod | null;
          coordinate_provenance: string | null;
          last_verified_at: string | null;
          verification_status: VerificationStatus;
          verification_notes: string | null;
          publication_status: PublicationStatus;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          category_id: string;
          faculty_id?: string | null;
          department_id?: string | null;
          parent_location_id?: string | null;
          name: string;
          slug: string;
          alt_names?: string[];
          description?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          footprint_geojson?: Json | null;
          floor_info?: string | null;
          room_number?: string | null;
          entrance_instructions?: string | null;
          accessibility_notes?: string | null;
          opening_hours?: string | null;
          public_contact?: string | null;
          survey_accuracy_meters?: number | null;
          collection_method?: DataCollectionMethod | null;
          coordinate_provenance?: string | null;
          last_verified_at?: string | null;
          verification_status?: VerificationStatus;
          verification_notes?: string | null;
          publication_status?: PublicationStatus;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          category_id?: string;
          faculty_id?: string | null;
          department_id?: string | null;
          parent_location_id?: string | null;
          name?: string;
          slug?: string;
          alt_names?: string[];
          description?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          footprint_geojson?: Json | null;
          floor_info?: string | null;
          room_number?: string | null;
          entrance_instructions?: string | null;
          accessibility_notes?: string | null;
          opening_hours?: string | null;
          public_contact?: string | null;
          survey_accuracy_meters?: number | null;
          collection_method?: DataCollectionMethod | null;
          coordinate_provenance?: string | null;
          last_verified_at?: string | null;
          verification_status?: VerificationStatus;
          verification_notes?: string | null;
          publication_status?: PublicationStatus;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      location_entrances: {
        Row: {
          id: string;
          location_id: string;
          entrance_name: string;
          latitude: number;
          longitude: number;
          description: string | null;
          accessibility_info: string | null;
          access_type: EntranceAccessType;
          verification_status: VerificationStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          location_id: string;
          entrance_name: string;
          latitude: number;
          longitude: number;
          description?: string | null;
          accessibility_info?: string | null;
          access_type?: EntranceAccessType;
          verification_status?: VerificationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          location_id?: string;
          entrance_name?: string;
          latitude?: number;
          longitude?: number;
          description?: string | null;
          accessibility_info?: string | null;
          access_type?: EntranceAccessType;
          verification_status?: VerificationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      location_photos: {
        Row: {
          id: string;
          location_id: string;
          storage_bucket: string;
          storage_path: string;
          caption: string | null;
          alt_text: string;
          photo_type: PhotoType;
          photographer_or_source: string | null;
          usage_authorization: string | null;
          display_order: number;
          is_primary: boolean;
          publication_status: PhotoStatus;
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          location_id: string;
          storage_bucket: string;
          storage_path: string;
          caption?: string | null;
          alt_text: string;
          photo_type?: PhotoType;
          photographer_or_source?: string | null;
          usage_authorization?: string | null;
          display_order?: number;
          is_primary?: boolean;
          publication_status?: PhotoStatus;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          location_id?: string;
          storage_bucket?: string;
          storage_path?: string;
          caption?: string | null;
          alt_text?: string;
          photo_type?: PhotoType;
          photographer_or_source?: string | null;
          usage_authorization?: string | null;
          display_order?: number;
          is_primary?: boolean;
          publication_status?: PhotoStatus;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      admin_memberships: {
        Row: {
          id: string;
          user_id: string;
          email: string;
          full_name: string | null;
          role: AdminRole;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          email: string;
          full_name?: string | null;
          role: AdminRole;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          email?: string;
          full_name?: string | null;
          role?: AdminRole;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          actor_id: string | null;
          actor_email: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          details: Json;
          created_at: string;
        };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      application_settings: {
        Row: {
          id: number;
          public_app_name: string;
          verified_map_center_lat: number | null;
          verified_map_center_lng: number | null;
          default_zoom: number;
          enabled_map_providers: string[];
          public_contact_email: string | null;
          landing_tagline: string | null;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: number;
          public_app_name?: string;
          verified_map_center_lat?: number | null;
          verified_map_center_lng?: number | null;
          default_zoom?: number;
          enabled_map_providers?: string[];
          public_contact_email?: string | null;
          landing_tagline?: string | null;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: number;
          public_app_name?: string;
          verified_map_center_lat?: number | null;
          verified_map_center_lng?: number | null;
          default_zoom?: number;
          enabled_map_providers?: string[];
          public_contact_email?: string | null;
          landing_tagline?: string | null;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_active_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      current_admin_role: {
        Args: Record<string, never>;
        Returns: AdminRole | null;
      };
    };
    Enums: {
      publication_status: PublicationStatus;
      verification_status: VerificationStatus;
      admin_role: AdminRole;
      entrance_access_type: EntranceAccessType;
      data_collection_method: DataCollectionMethod;
      photo_type: PhotoType;
      photo_status: PhotoStatus;
    };
  };
}
