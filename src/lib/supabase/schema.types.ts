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
export type SurveySessionStatus =
  | 'draft'
  | 'recording'
  | 'paused'
  | 'completed'
  | 'awaiting_review'
  | 'verified'
  | 'archived';
export type GpsQualityClass = 'preferred' | 'caution' | 'poor' | 'rejected';
export type CheckpointType =
  | 'building_entrance'
  | 'facility_stop'
  | 'road_junction'
  | 'pedestrian_intersection'
  | 'path_crossing'
  | 'stairs'
  | 'ramp'
  | 'gate'
  | 'bridge_crossing'
  | 'accessibility_obstruction'
  | 'temporary_closure'
  | 'landmark';
export type NavigationNodeType =
  | 'building_entrance'
  | 'junction'
  | 'intersection'
  | 'gate'
  | 'landmark'
  | 'crossing';
export type PathSurfaceType =
  | 'paved'
  | 'interlock'
  | 'concrete'
  | 'unpaved_earth'
  | 'gravel'
  | 'covered_walkway'
  | 'stairs'
  | 'ramp'
  | 'unknown';
export type EdgeDirectionality = 'bidirectional' | 'forward_only';
export type CoverageAreaScope = 'campus' | 'community';
export type BoundaryLifecycleStatus = 'draft' | 'verified' | 'published' | 'archived';
export type CommunityCurationStatus = 'none' | 'featured' | 'hidden';
export type CommunityAccuracyFlag =
  | 'none'
  | 'inaccurate'
  | 'outdated'
  | 'outside_boundary'
  | 'closed';
export type GatewayKind =
  | 'main_gate'
  | 'pedestrian_gate'
  | 'entrance_exit'
  | 'community_connector';
export type GatewayOperationalStatus =
  | 'open'
  | 'restricted'
  | 'closed'
  | 'maintenance';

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
          coverage_scope: CoverageAreaScope;
          google_place_id: string | null;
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
          coverage_scope?: CoverageAreaScope;
          google_place_id?: string | null;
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
          coverage_scope?: CoverageAreaScope;
          google_place_id?: string | null;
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
          gps_preferred_max_meters: number;
          gps_caution_max_meters: number;
          walking_speed_mps: number;
          network_match_tolerance_meters: number;
          arrival_radius_meters: number;
          community_discovery_enabled: boolean;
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
          gps_preferred_max_meters?: number;
          gps_caution_max_meters?: number;
          walking_speed_mps?: number;
          network_match_tolerance_meters?: number;
          arrival_radius_meters?: number;
          community_discovery_enabled?: boolean;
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
          gps_preferred_max_meters?: number;
          gps_caution_max_meters?: number;
          walking_speed_mps?: number;
          network_match_tolerance_meters?: number;
          arrival_radius_meters?: number;
          community_discovery_enabled?: boolean;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      survey_sessions: {
        Row: {
          id: string;
          campus_id: string;
          administrator_id: string;
          survey_name: string;
          starting_location_id: string | null;
          session_status: SurveySessionStatus;
          review_status: VerificationStatus;
          started_at: string;
          ended_at: string | null;
          recorded_distance_meters: number;
          point_count: number;
          checkpoint_count: number;
          gap_count: number;
          quality_summary: Json;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          administrator_id: string;
          survey_name: string;
          starting_location_id?: string | null;
          session_status?: SurveySessionStatus;
          review_status?: VerificationStatus;
          started_at?: string;
          ended_at?: string | null;
          recorded_distance_meters?: number;
          point_count?: number;
          checkpoint_count?: number;
          gap_count?: number;
          quality_summary?: Json;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          administrator_id?: string;
          survey_name?: string;
          starting_location_id?: string | null;
          session_status?: SurveySessionStatus;
          review_status?: VerificationStatus;
          started_at?: string;
          ended_at?: string | null;
          recorded_distance_meters?: number;
          point_count?: number;
          checkpoint_count?: number;
          gap_count?: number;
          quality_summary?: Json;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      survey_track_points: {
        Row: {
          id: string;
          session_id: string;
          client_point_id: string;
          sequence_number: number;
          latitude: number;
          longitude: number;
          accuracy_meters: number;
          altitude_meters: number | null;
          speed_mps: number | null;
          heading_degrees: number | null;
          quality_class: GpsQualityClass;
          is_excluded: boolean;
          is_gap_marker: boolean;
          flag_reason: string | null;
          recorded_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          client_point_id: string;
          sequence_number: number;
          latitude: number;
          longitude: number;
          accuracy_meters: number;
          altitude_meters?: number | null;
          speed_mps?: number | null;
          heading_degrees?: number | null;
          quality_class?: GpsQualityClass;
          is_excluded?: boolean;
          is_gap_marker?: boolean;
          flag_reason?: string | null;
          recorded_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          session_id?: string;
          client_point_id?: string;
          sequence_number?: number;
          latitude?: number;
          longitude?: number;
          accuracy_meters?: number;
          altitude_meters?: number | null;
          speed_mps?: number | null;
          heading_degrees?: number | null;
          quality_class?: GpsQualityClass;
          is_excluded?: boolean;
          is_gap_marker?: boolean;
          flag_reason?: string | null;
          recorded_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      survey_checkpoints: {
        Row: {
          id: string;
          session_id: string;
          track_point_id: string | null;
          location_id: string | null;
          entrance_id: string | null;
          checkpoint_type: CheckpointType;
          label: string;
          latitude: number;
          longitude: number;
          accuracy_meters: number | null;
          notes: string | null;
          photo_id: string | null;
          captured_at: string;
          verification_status: VerificationStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          track_point_id?: string | null;
          location_id?: string | null;
          entrance_id?: string | null;
          checkpoint_type: CheckpointType;
          label: string;
          latitude: number;
          longitude: number;
          accuracy_meters?: number | null;
          notes?: string | null;
          photo_id?: string | null;
          captured_at?: string;
          verification_status?: VerificationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          session_id?: string;
          track_point_id?: string | null;
          location_id?: string | null;
          entrance_id?: string | null;
          checkpoint_type?: CheckpointType;
          label?: string;
          latitude?: number;
          longitude?: number;
          accuracy_meters?: number | null;
          notes?: string | null;
          photo_id?: string | null;
          captured_at?: string;
          verification_status?: VerificationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      survey_segments: {
        Row: {
          id: string;
          session_id: string;
          start_checkpoint_id: string | null;
          end_checkpoint_id: string | null;
          segment_name: string;
          raw_geojson: Json;
          processed_geojson: Json;
          distance_meters: number;
          quality_info: Json;
          verification_status: VerificationStatus;
          restrictions: string | null;
          revision_number: number;
          reviewed_by: string | null;
          review_notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          start_checkpoint_id?: string | null;
          end_checkpoint_id?: string | null;
          segment_name: string;
          raw_geojson: Json;
          processed_geojson: Json;
          distance_meters?: number;
          quality_info?: Json;
          verification_status?: VerificationStatus;
          restrictions?: string | null;
          revision_number?: number;
          reviewed_by?: string | null;
          review_notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          session_id?: string;
          start_checkpoint_id?: string | null;
          end_checkpoint_id?: string | null;
          segment_name?: string;
          raw_geojson?: Json;
          processed_geojson?: Json;
          distance_meters?: number;
          quality_info?: Json;
          verification_status?: VerificationStatus;
          restrictions?: string | null;
          revision_number?: number;
          reviewed_by?: string | null;
          review_notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      navigation_nodes: {
        Row: {
          id: string;
          campus_id: string;
          location_id: string | null;
          entrance_id: string | null;
          node_type: NavigationNodeType;
          name: string;
          latitude: number;
          longitude: number;
          is_step_free: boolean;
          verification_status: VerificationStatus;
          publication_status: PublicationStatus;
          source_checkpoint_id: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          location_id?: string | null;
          entrance_id?: string | null;
          node_type?: NavigationNodeType;
          name: string;
          latitude: number;
          longitude: number;
          is_step_free?: boolean;
          verification_status?: VerificationStatus;
          publication_status?: PublicationStatus;
          source_checkpoint_id?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          location_id?: string | null;
          entrance_id?: string | null;
          node_type?: NavigationNodeType;
          name?: string;
          latitude?: number;
          longitude?: number;
          is_step_free?: boolean;
          verification_status?: VerificationStatus;
          publication_status?: PublicationStatus;
          source_checkpoint_id?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      navigation_edges: {
        Row: {
          id: string;
          campus_id: string;
          from_node_id: string;
          to_node_id: string;
          edge_name: string | null;
          path_geojson: Json;
          distance_meters: number;
          estimated_cost_seconds: number;
          directionality: EdgeDirectionality;
          is_pedestrian_accessible: boolean;
          is_step_free: boolean;
          is_covered: boolean;
          surface_type: PathSurfaceType;
          is_closed: boolean;
          verification_status: VerificationStatus;
          publication_status: PublicationStatus;
          source_segment_id: string | null;
          revision_number: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          from_node_id: string;
          to_node_id: string;
          edge_name?: string | null;
          path_geojson: Json;
          distance_meters: number;
          estimated_cost_seconds: number;
          directionality?: EdgeDirectionality;
          is_pedestrian_accessible?: boolean;
          is_step_free?: boolean;
          is_covered?: boolean;
          surface_type?: PathSurfaceType;
          is_closed?: boolean;
          verification_status?: VerificationStatus;
          publication_status?: PublicationStatus;
          source_segment_id?: string | null;
          revision_number?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          from_node_id?: string;
          to_node_id?: string;
          edge_name?: string | null;
          path_geojson?: Json;
          distance_meters?: number;
          estimated_cost_seconds?: number;
          directionality?: EdgeDirectionality;
          is_pedestrian_accessible?: boolean;
          is_step_free?: boolean;
          is_covered?: boolean;
          surface_type?: PathSurfaceType;
          is_closed?: boolean;
          verification_status?: VerificationStatus;
          publication_status?: PublicationStatus;
          source_segment_id?: string | null;
          revision_number?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      route_closures: {
        Row: {
          id: string;
          campus_id: string;
          edge_id: string;
          reason: string;
          starts_at: string;
          ends_at: string | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          edge_id: string;
          reason: string;
          starts_at?: string;
          ends_at?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          edge_id?: string;
          reason?: string;
          starts_at?: string;
          ends_at?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      map_revisions: {
        Row: {
          id: string;
          campus_id: string;
          revision_label: string;
          summary: string;
          entity_scope: string;
          snapshot_meta: Json;
          published_by: string | null;
          published_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          revision_label: string;
          summary: string;
          entity_scope?: string;
          snapshot_meta?: Json;
          published_by?: string | null;
          published_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          revision_label?: string;
          summary?: string;
          entity_scope?: string;
          snapshot_meta?: Json;
          published_by?: string | null;
          published_at?: string;
        };
        Relationships: [];
      };
      site_media_assets: {
        Row: {
          id: string;
          slot_key: string;
          title: string;
          caption: string | null;
          alt_text: string;
          storage_bucket: 'campus-photos-draft' | 'campus-photos-published';
          storage_path: string;
          photographer_or_source: string | null;
          usage_authorization: string | null;
          is_authorized: boolean;
          display_order: number;
          publication_status: PhotoStatus;
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slot_key: string;
          title: string;
          caption?: string | null;
          alt_text: string;
          storage_bucket: 'campus-photos-draft' | 'campus-photos-published';
          storage_path: string;
          photographer_or_source?: string | null;
          usage_authorization?: string | null;
          is_authorized?: boolean;
          display_order?: number;
          publication_status?: PhotoStatus;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slot_key?: string;
          title?: string;
          caption?: string | null;
          alt_text?: string;
          storage_bucket?: 'campus-photos-draft' | 'campus-photos-published';
          storage_path?: string;
          photographer_or_source?: string | null;
          usage_authorization?: string | null;
          is_authorized?: boolean;
          display_order?: number;
          publication_status?: PhotoStatus;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      coverage_boundaries: {
        Row: {
          id: string;
          campus_id: string;
          area_scope: CoverageAreaScope;
          boundary_name: string;
          description: string | null;
          is_official_admin_boundary: boolean;
          boundary_geojson: Json;
          status: BoundaryLifecycleStatus;
          is_discovery_enabled: boolean;
          version_number: number;
          verification_notes: string | null;
          verified_by: string | null;
          verified_at: string | null;
          published_by: string | null;
          published_at: string | null;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          area_scope: CoverageAreaScope;
          boundary_name: string;
          description?: string | null;
          is_official_admin_boundary?: boolean;
          boundary_geojson: Json;
          status?: BoundaryLifecycleStatus;
          is_discovery_enabled?: boolean;
          version_number?: number;
          verification_notes?: string | null;
          verified_by?: string | null;
          verified_at?: string | null;
          published_by?: string | null;
          published_at?: string | null;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          area_scope?: CoverageAreaScope;
          boundary_name?: string;
          description?: string | null;
          is_official_admin_boundary?: boolean;
          boundary_geojson?: Json;
          status?: BoundaryLifecycleStatus;
          is_discovery_enabled?: boolean;
          version_number?: number;
          verification_notes?: string | null;
          verified_by?: string | null;
          verified_at?: string | null;
          published_by?: string | null;
          published_at?: string | null;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      community_place_curations: {
        Row: {
          id: string;
          campus_id: string;
          google_place_id: string;
          display_label: string | null;
          curation_status: CommunityCurationStatus;
          is_verified_by_uat: boolean;
          admin_notes: string | null;
          accuracy_flag: CommunityAccuracyFlag;
          flag_details: string | null;
          duplicate_campus_location_id: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          google_place_id: string;
          display_label?: string | null;
          curation_status?: CommunityCurationStatus;
          is_verified_by_uat?: boolean;
          admin_notes?: string | null;
          accuracy_flag?: CommunityAccuracyFlag;
          flag_details?: string | null;
          duplicate_campus_location_id?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          google_place_id?: string;
          display_label?: string | null;
          curation_status?: CommunityCurationStatus;
          is_verified_by_uat?: boolean;
          admin_notes?: string | null;
          accuracy_flag?: CommunityAccuracyFlag;
          flag_details?: string | null;
          duplicate_campus_location_id?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      campus_gateways: {
        Row: {
          id: string;
          campus_id: string;
          location_id: string | null;
          node_id: string;
          name: string;
          slug: string;
          gateway_kind: GatewayKind;
          latitude: number;
          longitude: number;
          external_access_lat: number | null;
          external_access_lng: number | null;
          is_step_free: boolean;
          is_accessible: boolean;
          accessibility_notes: string | null;
          operational_status: GatewayOperationalStatus;
          verification_status: VerificationStatus;
          publication_status: PublicationStatus;
          is_enabled: boolean;
          photo_url: string | null;
          admin_notes: string | null;
          verified_by: string | null;
          verified_at: string | null;
          published_by: string | null;
          published_at: string | null;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campus_id: string;
          location_id?: string | null;
          node_id: string;
          name: string;
          slug: string;
          gateway_kind?: GatewayKind;
          latitude: number;
          longitude: number;
          external_access_lat?: number | null;
          external_access_lng?: number | null;
          is_step_free?: boolean;
          is_accessible?: boolean;
          accessibility_notes?: string | null;
          operational_status?: GatewayOperationalStatus;
          verification_status?: VerificationStatus;
          publication_status?: PublicationStatus;
          is_enabled?: boolean;
          photo_url?: string | null;
          admin_notes?: string | null;
          verified_by?: string | null;
          verified_at?: string | null;
          published_by?: string | null;
          published_at?: string | null;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campus_id?: string;
          location_id?: string | null;
          node_id?: string;
          name?: string;
          slug?: string;
          gateway_kind?: GatewayKind;
          latitude?: number;
          longitude?: number;
          external_access_lat?: number | null;
          external_access_lng?: number | null;
          is_step_free?: boolean;
          is_accessible?: boolean;
          accessibility_notes?: string | null;
          operational_status?: GatewayOperationalStatus;
          verification_status?: VerificationStatus;
          publication_status?: PublicationStatus;
          is_enabled?: boolean;
          photo_url?: string | null;
          admin_notes?: string | null;
          verified_by?: string | null;
          verified_at?: string | null;
          published_by?: string | null;
          published_at?: string | null;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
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
      publish_campus_navigation_graph: {
        Args: {
          p_campus_id: string;
          p_revision_label: string;
          p_summary: string;
        };
        Returns: string;
      };
      split_navigation_edge_at_junction: {
        Args: {
          p_existing_edge_id: string;
          p_junction_node_id: string;
          p_first_half_geojson: Json;
          p_second_half_geojson: Json;
          p_edge_name?: string | null;
        };
        Returns: Json;
      };
      verify_admin_write_capability: {
        Args: Record<string, never>;
        Returns: Json;
      };
      publish_coverage_boundary: {
        Args: {
          p_boundary_id: string;
          p_enable_discovery?: boolean;
        };
        Returns: Database['public']['Tables']['coverage_boundaries']['Row'];
      };
      restore_last_valid_coverage_boundary: {
        Args: {
          p_campus_id: string;
          p_area_scope: CoverageAreaScope;
        };
        Returns: Database['public']['Tables']['coverage_boundaries']['Row'];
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
      survey_session_status: SurveySessionStatus;
      gps_quality_class: GpsQualityClass;
      checkpoint_type: CheckpointType;
      navigation_node_type: NavigationNodeType;
      path_surface_type: PathSurfaceType;
      edge_directionality: EdgeDirectionality;
      coverage_area_scope: CoverageAreaScope;
      boundary_lifecycle_status: BoundaryLifecycleStatus;
      community_curation_status: CommunityCurationStatus;
      community_accuracy_flag: CommunityAccuracyFlag;
      gateway_kind: GatewayKind;
      gateway_operational_status: GatewayOperationalStatus;
    };
  };
}
