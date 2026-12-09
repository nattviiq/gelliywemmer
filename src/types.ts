export interface BlockStyle {
  bgColor: string;
  textColor: string;
  laceColor: string;
  borderRadius: number;
}

export interface FrameTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export interface ContactLink {
  id: string;
  label: string;
  sublabel: string;
  url: string;
  style: BlockStyle;
}

export interface MusicSettings {
  url: string;
  fileName: string;
  enabled: boolean;
  volume: number;
}

export interface ParticleSettings {
  enabled: boolean;
  opacity: number;
  imageUrl: string;
  density: number;
}

export interface FontSettings {
  family: string;
  sourceUrl: string;
  fileName: string;
}

export interface SiteConfig {
  pageBgColor: string;
  pageBgImageUrl: string;
  shopName: string;
  bio1: string;
  bio2: string;
  profileImageUrl: string;
  coverImageUrl: string;
  frameImageUrl: string;
  frameTransform: FrameTransform;
  contactTitle: string;
  contactNote: string;
  contactLinks: [ContactLink, ContactLink];
  creditBio: string;
  writeReviewLabel: string;
  blockStyles: {
    block1: BlockStyle;
    block2: BlockStyle;
    block3: BlockStyle;
    contactMain: BlockStyle;
    creditSummary: BlockStyle;
    creditButton: BlockStyle;
    creditList: BlockStyle;
  };
  music: MusicSettings;
  particles: ParticleSettings;
  font: FontSettings;
}

export interface ReviewItem {
  id: string;
  name: string;
  hearts: number;
  review: string;
  photoUrl?: string;
  createdAt: string;
  dateLabel: string;
}

export interface SiteDataResponse {
  config: SiteConfig;
  reviews: ReviewItem[];
}
