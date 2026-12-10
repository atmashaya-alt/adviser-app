// Group-benefit opportunity signal — shared by the client Employer card and
// the Group Schemes pipeline.
//
// A client whose FNA shows no / weak employer group cover is evidence that
// their workplace scheme is absent or uncompetitive → the employer is a warm
// B2B lead.

export type GroupCoverRow = {
  employer_group_life: number | null;
  employer_group_ip_monthly: number | null;
  employer_group_disability_monthly: number | null;
  employer_group_funeral: number | null;
};

export type GroupGaps = { life: boolean; ip: boolean; cd: boolean; funeral: boolean };

const pos = (n: number | null | undefined) => typeof n === 'number' && n > 0;

export function groupGaps(fna: GroupCoverRow | null | undefined): GroupGaps {
  return {
    life:    !pos(fna?.employer_group_life),
    ip:      !pos(fna?.employer_group_ip_monthly),
    cd:      !pos(fna?.employer_group_disability_monthly),
    funeral: !pos(fna?.employer_group_funeral),
  };
}

export function gapCount(g: GroupGaps): number {
  return [g.life, g.ip, g.cd, g.funeral].filter(Boolean).length;
}

export const GAP_LABEL: Record<keyof GroupGaps, string> = {
  life: 'No group life',
  ip: 'No group IP',
  cd: 'No group disability',
  funeral: 'No group funeral',
};

// A client is a "weak cover" data point for the employer opportunity when they
// are missing at least half of the four group benefits.
export function isWeakCover(fna: GroupCoverRow | null | undefined): boolean {
  return gapCount(groupGaps(fna)) >= 2;
}
