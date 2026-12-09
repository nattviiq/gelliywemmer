import type { SiteConfig } from './types.ts';

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  pageBgColor: '#FFF5F8',
  pageBgImageUrl: '',
  shopName: 'ชื่อร้านของคุณ',
  bio1: 'พื้นที่แนะนำร้านและข้อความต้อนรับน่ารักๆ สามารถแก้ไขได้ในระบบหลังบ้าน',
  bio2: 'เปิดให้บริการทุกวัน · จัดส่งไว · ใส่ใจทุกรายละเอียด',
  profileImageUrl: '',
  coverImageUrl: '',
  frameImageUrl: '',
  frameTransform: {
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
  },
  contactTitle: '♡ contact',
  contactNote: '',
  contactLinks: [
    {
      id: 'contact-1',
      label: 'ช่องทางติดต่อ 1',
      sublabel: 'แตะเพื่อเปิดลิงก์',
      url: '',
      style: {
        bgColor: '#FFFFFF',
        textColor: '#5C3A47',
        laceColor: '#F8C8DC',
        borderRadius: 20,
      },
    },
    {
      id: 'contact-2',
      label: 'ช่องทางติดต่อ 2',
      sublabel: 'แตะเพื่อเปิดลิงก์',
      url: '',
      style: {
        bgColor: '#FFEBF2',
        textColor: '#5C3A47',
        laceColor: '#FFFFFF',
        borderRadius: 20,
      },
    },
  ],
  creditBio: 'ขอบคุณทุกความไว้วางใจและทุกคำรีวิวจากลูกค้าที่น่ารักเสมอมาค่ะ',
  writeReviewLabel: 'เขียนรีวิว',
  blockStyles: {
    block1: {
      bgColor: '#FFFFFF',
      textColor: '#5C3A47',
      laceColor: '#FAD4E4',
      borderRadius: 26,
    },
    block2: {
      bgColor: '#FFEFF5',
      textColor: '#5C3A47',
      laceColor: '#FFFFFF',
      borderRadius: 22,
    },
    block3: {
      bgColor: '#FFE4EE',
      textColor: '#5C3A47',
      laceColor: '#FFFFFF',
      borderRadius: 24,
    },
    contactMain: {
      bgColor: '#FFFFFF',
      textColor: '#5C3A47',
      laceColor: '#FAD4E4',
      borderRadius: 24,
    },
    creditSummary: {
      bgColor: '#FFFFFF',
      textColor: '#5C3A47',
      laceColor: '#FAD4E4',
      borderRadius: 24,
    },
    creditButton: {
      bgColor: '#FFE4EE',
      textColor: '#5C3A47',
      laceColor: '#FFFFFF',
      borderRadius: 22,
    },
    creditList: {
      bgColor: '#FFFFFF',
      textColor: '#5C3A47',
      laceColor: '#FAD4E4',
      borderRadius: 24,
    },
  },
  music: {
    url: '',
    fileName: '',
    enabled: true,
    volume: 0.65,
  },
  particles: {
    enabled: true,
    opacity: 0.72,
    imageUrl: '',
    density: 18,
  },
  font: {
    family: '',
    sourceUrl: '',
    fileName: '',
  },
};
