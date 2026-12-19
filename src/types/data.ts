export interface ControlRecord {
  id?: string;
  status: string;
  neg: Date | null;
  mes1: string;
  resp: string;
  cliente: string;
  type: string;
  biz: string;
  enc: string;
  chas: string;
  mat: string;
  model: string;
  version: string;
  gar: string;
  qor: number;
  xev: number;
  bev: number;
  mPerf: number;
  /** M Performance Accessories (marca de classificação, 0/1). */
  mpa: number;
  /** GKL (marca de classificação, 0/1). */
  gkl: number;
  csc: number;
  ret: number;
  fin: string;
  week198: string;
  dmat: Date | null;
  date298: Date | null;
  dfat: Date | null;
  obs: string;
  /** Receção do email "matrícula pedida" (preenchido pela sincronização); null = pedido por confirmar. */
  matPedidaEm?: Date | null;
}

export interface ObjetivoTotal {
  mes: string;
  range3: number;
  orcado: number;
  range2: number;
  real: number;
  /** Objetivo mensal de retails QoR (0 = sem objetivo). */
  qor?: number;
  /** Objetivo mensal de retails BEV (0 = sem objetivo). */
  bev?: number;
}

export interface ObjetivoResp {
  mes: string;
  resp: string;
  objetivo: number;
}

export interface AppData {
  control: ControlRecord[];
  objetivosTotal: ObjetivoTotal[];
  objetivosResp: ObjetivoResp[];
  lastUpdated: string;
}

export interface PeriodFilter {
  years: number[];
  quarters: number[];
  months: number[];
}
