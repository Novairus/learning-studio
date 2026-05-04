export type CourseStatus = 'draft' | 'published' | 'archived';
export type BlockType = 'content' | 'remedial';
export type BlockStatus = 'draft' | 'incomplete' | 'complete' | 'error';

export interface VideoAsset {
  id: string;
  provider: string;
  provider_asset_id: string;
  playback_url: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  title: string | null;
  metadata_json: Record<string, unknown> | null;
  created_at: string;
}

export interface BlockOption {
  id: string;
  block_id: string;
  label: string;
  order_index: number;
  is_correct: boolean;
}

export interface LearningBlock {
  id: string;
  course_id: string;
  title: string;
  summary: string | null;
  block_type: BlockType;
  status: BlockStatus;
  video_asset_id: string | null;
  video_asset: VideoAsset | null;
  has_question: boolean;
  question_text: string | null;
  allow_multiple_correct: boolean;
  is_certification: boolean;
  correct_next_block_id: string | null;
  incorrect_next_block_id: string | null;
  default_next_block_id: string | null;
  position_x: number;
  position_y: number;
  options: BlockOption[];
  created_at: string;
  updated_at: string;
}

export interface Course {
  id: string;
  title: string;
  description: string | null;
  status: CourseStatus;
  root_block_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ValidationIssue {
  block_id: string | null;
  severity: 'error' | 'warning';
  message: string;
}

export interface CourseValidation {
  course_id: string;
  is_valid: boolean;
  issues: ValidationIssue[];
}

export interface GraphVisualization {
  course_id: string;
  nodes: LearningBlock[];
  edges: GraphEdge[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: 'correct' | 'incorrect' | 'default';
  label: string;
}
