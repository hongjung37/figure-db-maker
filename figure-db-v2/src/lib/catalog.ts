import type { Category } from './domain';

/** 데모용 제품 카탈로그. 등장하는 작품·제조사·제품은 모두 지어낸 것이다. */
export interface Product {
  name: string;
  character: string;
  series: string;
  manufacturer: string;
  category: Category;
  scale: string;
  genre: string;
  height: number;
  depth: number;
  /** art가 없을 때만 쓴다. 있으면 그림 비율로 계산한다 */
  width?: number;
  price: number;
  art?: string;
}

const A = '유리정원의 아르카나';
const N = '네온 항로 2099';
const M = '달토끼 우편국';
const G = '철벽기동대 그란';
const W = '여름, 등대, 고래';
const B = '밤의 악단';

export const CATALOG: Product[] = [
  { art: 'serena', name: '세레나 유리정원의 마녀 Ver.', character: '세레나', series: A, manufacturer: '모루 스튜디오', category: 'scale', scale: '1/7', genre: '판타지', height: 26, depth: 13, price: 248000 },
  { art: 'rowen', name: '로웬 서약의 창 Ver.', character: '로웬', series: A, manufacturer: '모루 스튜디오', category: 'scale', scale: '1/7', genre: '판타지', height: 27.5, depth: 14, price: 279000 },
  { art: 'mir', name: '유리룡 미르', character: '미르', series: A, manufacturer: '오로라웍스', category: 'etc', scale: '논스케일', genre: '판타지', height: 14, depth: 12, price: 86000 },
  { art: 'kai', name: '카이 심야 배송 Ver.', character: '카이', series: N, manufacturer: '하늘공방', category: 'scale', scale: '1/7', genre: 'SF', height: 25, depth: 12, price: 219000 },
  { art: 'yuzu', name: '유즈 드론 파일럿 Ver.', character: '유즈', series: N, manufacturer: '하늘공방', category: 'scale', scale: '1/7', genre: 'SF', height: 24.5, depth: 13, price: 236000 },
  { art: 'hound', name: 'VX-07 하운드', character: '하운드', series: N, manufacturer: '픽셀포지', category: 'action', scale: '1/12', genre: 'SF', height: 13, depth: 8, price: 128000 },
  { art: 'haru', name: '꼬마콩 하루', character: '하루', series: M, manufacturer: '라쿤토이즈', category: 'sd', scale: '논스케일', genre: '일상', height: 11.6, depth: 6, price: 62000 },
  { art: 'dan', name: '꼬마콩 단', character: '단', series: M, manufacturer: '라쿤토이즈', category: 'sd', scale: '논스케일', genre: '일상', height: 10.4, depth: 6, price: 62000 },
  { art: 'tori', name: '배달부 토리 소프트비닐', character: '토리', series: M, manufacturer: '라쿤토이즈', category: 'etc', scale: '논스케일', genre: '일상', height: 10, depth: 7, price: 38000 },
  { art: 'gran', name: 'MG 그란 MK-II', character: '그란', series: G, manufacturer: '픽셀포지', category: 'kit', scale: '1/100', genre: '로봇', height: 18, depth: 9, price: 74000 },
  { art: 'granDesert', name: 'MG 그란 사막 중장형', character: '그란', series: G, manufacturer: '픽셀포지', category: 'kit', scale: '1/100', genre: '로봇', height: 18.5, depth: 10, price: 92000 },
  { art: 'nagi', name: '나기 여름 언덕 Ver.', character: '나기', series: W, manufacturer: '오로라웍스', category: 'scale', scale: '1/8', genre: '일상', height: 21.5, depth: 11, price: 189000 },
  { art: 'parang', name: '꼬마콩 파랑', character: '파랑', series: W, manufacturer: '라쿤토이즈', category: 'sd', scale: '논스케일', genre: '일상', height: 10.2, depth: 6, price: 64000 },
  { art: 'mochi', name: '고래 모찌 디오라마', character: '모찌', series: W, manufacturer: '오로라웍스', category: 'etc', scale: '논스케일', genre: '일상', height: 9, depth: 10, price: 58000 },
  { art: 'ria', name: '리아 야상곡 Ver.', character: '리아', series: B, manufacturer: '모루 스튜디오', category: 'scale', scale: '1/7', genre: '음악', height: 24, depth: 13, price: 254000 },
  { art: 'setsu', name: '세츠 홍우산 Ver.', character: '세츠', series: B, manufacturer: '하늘공방', category: 'scale', scale: '1/7', genre: '음악', height: 28, depth: 15, price: 298000 },
  { art: 'riaMini', name: '꼬마콩 리아', character: '리아', series: B, manufacturer: '라쿤토이즈', category: 'sd', scale: '논스케일', genre: '음악', height: 10, depth: 6, price: 65000 },
  { name: '세레나 겨울 온실 Ver.', character: '세레나', series: A, manufacturer: '모루 스튜디오', category: 'scale', scale: '1/7', genre: '판타지', height: 25, width: 14, depth: 14, price: 268000 },
  { name: '로웬 경품 피규어 훈련복', character: '로웬', series: A, manufacturer: '오로라웍스', category: 'prize', scale: '논스케일', genre: '판타지', height: 20, width: 9, depth: 9, price: 24000 },
  { name: '꼬마콩 카이', character: '카이', series: N, manufacturer: '라쿤토이즈', category: 'sd', scale: '논스케일', genre: 'SF', height: 10, width: 7, depth: 6, price: 64000 },
  { name: '유즈 아크릴 스탠드', character: '유즈', series: N, manufacturer: '하늘공방', category: 'goods', scale: '', genre: 'SF', height: 15, width: 8, depth: 4, price: 18000 },
  { name: 'HG 그란 양산형', character: '그란', series: G, manufacturer: '픽셀포지', category: 'kit', scale: '1/144', genre: '로봇', height: 12.5, width: 8, depth: 6, price: 28000 },
  { name: '나기 등대지기 Ver.', character: '나기', series: W, manufacturer: '오로라웍스', category: 'scale', scale: '1/8', genre: '일상', height: 22, width: 12, depth: 12, price: 198000 },
  { name: '세츠 경품 피규어 악장', character: '세츠', series: B, manufacturer: '오로라웍스', category: 'prize', scale: '논스케일', genre: '음악', height: 21, width: 9, depth: 9, price: 26000 },
];
