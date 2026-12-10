// Employer / group-scheme lead — shared type + option metadata.

export type Employer = {
  id: string;
  name: string;
  industry: string;
  size_bracket: string;
  hr_contact_name: string;
  hr_contact_role: string;
  hr_contact_email: string;
  hr_contact_phone: string;
  preferred_channel: string;
  scheme_status: SchemeStatus;
  lead_status: LeadStatus;
  notes: string;
  source: 'ADVISER' | 'CLIENT_REFERRAL';
  referred_by_sa_id: string | null;
  owner_adviser_id: string | null;
  created_at: string;
  updated_at: string;
};

export type LeadStatus =
  | 'NOT_CONTACTED' | 'CONTACTED' | 'MEETING' | 'QUOTING' | 'WON' | 'LOST' | 'NO_INTEREST';

export type SchemeStatus = 'UNKNOWN' | 'NONE' | 'OUTDATED' | 'COMPETITIVE';

export const LEAD_STATUSES: LeadStatus[] =
  ['NOT_CONTACTED', 'CONTACTED', 'MEETING', 'QUOTING', 'WON', 'LOST', 'NO_INTEREST'];

export const LEAD_STATUS_META: Record<LeadStatus, { label: string; color: string; bg: string }> = {
  NOT_CONTACTED: { label: 'Not contacted', color: '#A78BFA', bg: 'rgba(124,58,237,.15)' },
  CONTACTED:     { label: 'Contacted',     color: '#67E8F9', bg: 'rgba(8,145,178,.15)' },
  MEETING:       { label: 'Meeting',       color: '#60A5FA', bg: 'rgba(37,99,235,.15)' },
  QUOTING:       { label: 'Quoting',       color: '#FCD34D', bg: 'rgba(202,138,4,.16)' },
  WON:           { label: 'Won',           color: '#6EE7B7', bg: 'rgba(5,150,105,.22)' },
  LOST:          { label: 'Lost',          color: '#475569', bg: 'rgba(71,85,105,.12)' },
  NO_INTEREST:   { label: 'No interest',   color: '#F87171', bg: 'rgba(239,68,68,.12)' },
};

export const NEXT_LEAD_STATUS: Partial<Record<LeadStatus, LeadStatus>> = {
  NOT_CONTACTED: 'CONTACTED',
  CONTACTED: 'MEETING',
  MEETING: 'QUOTING',
  QUOTING: 'WON',
};

export const SCHEME_STATUSES: SchemeStatus[] = ['UNKNOWN', 'NONE', 'OUTDATED', 'COMPETITIVE'];

export const SCHEME_STATUS_META: Record<SchemeStatus, { label: string; color: string }> = {
  UNKNOWN:     { label: 'Scheme unknown',       color: '#94A3B8' },
  NONE:        { label: 'No scheme',            color: '#F87171' },
  OUTDATED:    { label: 'Outdated / weak',      color: '#FBBF24' },
  COMPETITIVE: { label: 'Competitive',          color: '#34D399' },
};

export const SIZE_BRACKETS = ['', '1-10', '11-50', '51-200', '201-500', '500+'];
export const CHANNELS = ['', 'Email', 'Phone', 'WhatsApp', 'LinkedIn', 'In person'];

export const emptyEmployer = (name: string): Partial<Employer> => ({
  name,
  scheme_status: 'UNKNOWN',
  lead_status: 'NOT_CONTACTED',
});
