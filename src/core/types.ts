export type ZodiacSign =
  | '白羊座'
  | '金牛座'
  | '双子座'
  | '巨蟹座'
  | '狮子座'
  | '处女座'
  | '天秤座'
  | '天蝎座'
  | '射手座'
  | '摩羯座'
  | '水瓶座'
  | '双鱼座';

export type Period = 'week' | 'month' | 'year';
export type PeriodArg = Period | 'auto';

export interface BloggerConfig {
  id: string;
  name: string;
  columnPath: string;
  defaultEnabled: boolean;
  periods: Period[];
  weekStartDay: number; // 1 = Monday, 4 = Thursday
  titleAliases: string[];
}

export interface PersonProfile {
  label: string;
  sign: ZodiacSign;
}

export interface Profile {
  sun: ZodiacSign;
  rising: ZodiacSign | null;
  people: PersonProfile[];
  bloggers: string[];
  updated_at: string;
}

export interface DeliveryEntry {
  url: string;
  title: string;
  delivered_at: string;
}

export interface DeliveryState {
  delivered: Record<string, Record<string, Record<string, DeliveryEntry>>>;
}

export interface ArticleSummary {
  title: string;
  url: string;
  bloggerId: string;
  period: Period;
  periodKey: string;
  dateRange?: string;
}

export interface HoroscopeItem {
  blogger_id: string;
  blogger_name: string;
  period: Period;
  period_key: string;
  title: string;
  source_url: string;
  date_range?: string;
  overview: string;
  sign_sections: Partial<Record<ZodiacSign, string>>;
  sign_urls?: Partial<Record<ZodiacSign, string>>;
}

export type SkipReason =
  | 'UNSUPPORTED_PERIOD'
  | 'ALREADY_DELIVERED'
  | 'NOT_PUBLISHED_YET'
  | 'SOURCE_UNREACHABLE'
  | 'PARSE_FAILED'
  | 'SIGN_NOT_FOUND';

export interface SkippedItem {
  blogger_id: string;
  blogger_name: string;
  period: Period;
  period_key?: string;
  reason: SkipReason;
  message: string;
  source_url?: string;
  missing_signs?: ZodiacSign[];
}

export interface FetchOptions {
  period: PeriodArg;
  signs?: string[];
  person?: string;
  includePeople?: boolean;
  bloggers?: string[];
  onlyNew?: boolean;
  markDelivered?: boolean;
  refresh?: boolean;
  next?: boolean;
  year?: number;
  now?: Date;
}

export interface FetchResult {
  period: PeriodArg;
  periods_resolved: Period[];
  period_keys: Partial<Record<Period, string>>;
  target_signs: ZodiacSign[];
  profile_used: boolean;
  sun?: ZodiacSign;
  rising?: ZodiacSign | null;
  items: HoroscopeItem[];
  skipped: SkippedItem[];
  fetched_at: string;
}

export interface CheckItem {
  blogger_id: string;
  blogger_name: string;
  period: Period;
  supported: boolean;
  published: boolean;
  period_key?: string;
  title?: string;
  source_url?: string;
  date_range?: string;
  delivered_signs: ZodiacSign[];
  new_signs: ZodiacSign[];
  error_code?: string;
  error_message?: string;
}

export interface CheckResult {
  period: PeriodArg;
  periods_resolved: Period[];
  target_signs: ZodiacSign[];
  checks: CheckItem[];
  checked_at: string;
}

export interface DoctorCheck {
  name: string;
  ok: boolean;
  message: string;
  blogger_id?: string;
  url?: string;
  period?: Period;
}

export interface DoctorResult {
  ok: boolean;
  source: string;
  config_dir: string;
  profile_initialized: boolean;
  checks: DoctorCheck[];
  checked_at: string;
}
