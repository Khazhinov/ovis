export interface SpaceFolder {
  id: string;
  name: string;
  parent: string | null;
  folded: boolean;
  spaces: string[];
}

export interface LimitRow {
  agent: string;
  label: string;
  stale: boolean;
  credits: number;
  text: string;
  counts?: { name: string; value: string }[];
  detail?: string;
  windows: { name: string; used: number | null; reset: number | null }[];
}

export interface HerdrMods {
  groups: SpaceFolder[];
  favorites?: string[] | undefined;
  limits: LimitRow[];
  left: boolean;
}
