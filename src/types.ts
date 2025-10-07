export type TimestampMS = number; // Unix ms

export interface PortfolioOverview {
  netWorth: number;
  currency: string;
  allocations: Array<{ key: string; value: number; unit?: string }>;
  topPositions: Array<{ asset: string; amount: string; value: number; location?: string }>;
  asOf: TimestampMS;
}

export interface TxEvent {
  id: string; // stable ID, typically `${event_identifier}:${sequence_index}`
  timestamp: TimestampMS;
  asset?: string;
  amount?: string;
  type?: string;
  subtype?: string;
  counterparty?: string;
  notes?: string;
}

export interface TxPage {
  items: TxEvent[];
  nextCursor?: string;
}

export interface PricePoint {
  asset: string;
  value: number;
  currency: string;
  at?: TimestampMS;
}

export interface PositionRow {
  location: string;
  asset: string;
  amount: string;
  value?: number;
}

export interface PnLSummary {
  from: TimestampMS;
  to: TimestampMS;
  realized?: number;
  unrealized?: number;
  currency: string;
}

