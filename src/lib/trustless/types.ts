// Tipos del cliente Trustless Work (multi-release, testnet).
// Fuente: https://dev.api.trustlesswork.com/docs-json y docs.trustlesswork.com

export interface TrustlessRoles {
  approver: string;
  serviceProvider: string;
  platformAddress: string;
  releaseSigner: string;
  disputeResolver: string;
}

export interface TrustlessMilestoneInput {
  description: string;
  /** Monto en USDC (ver docs/trustless-work.md: unidad NO VERIFICADA). */
  amount: number;
  receiver: string;
}

export interface TrustlessTrustline {
  /** Emisor del activo (USDC testnet) o contrato, según la API. */
  address: string;
  symbol: string;
}

export interface DeployMultiReleaseInput {
  signer: string;
  engagementId: string;
  title: string;
  description: string;
  roles: TrustlessRoles;
  /** Unidad NO VERIFICADA (docs: 0.5; máximo 99). */
  platformFee: number;
  milestones: TrustlessMilestoneInput[];
  trustline: TrustlessTrustline;
}

export interface FundEscrowInput {
  contractId: string;
  signer: string;
  amount: number;
}

export interface ChangeMilestoneStatusInput {
  contractId: string;
  milestoneIndex: number | string;
  newEvidence: string;
  newStatus: string;
  serviceProvider: string;
}

export interface ApproveMilestoneInput {
  contractId: string;
  milestoneIndex: number | string;
  approver: string;
}

export interface ReleaseMilestoneInput {
  contractId: string;
  milestoneIndex: number | string;
  releaseSigner: string;
}

export interface DisputeMilestoneInput {
  contractId: string;
  milestoneIndex: number | string;
  signer: string;
}

export interface Distribucion {
  address: string;
  /** Monto en unidades del token. */
  amount: number;
}

export interface ResolveDisputeInput {
  contractId: string;
  milestoneIndex: number | string;
  disputeResolver: string;
  distributions: Distribucion[];
}

export interface WithdrawInput {
  contractId: string;
  disputeResolver: string;
  distributions: Distribucion[];
}

/** Resultado de operaciones sin firmar: el usuario firma este XDR en su wallet. */
export interface UnsignedTx {
  xdr: string;
}

export interface SendTransactionResult {
  status: string;
  message?: string;
  /** Presente tras desplegar el escrow. */
  contractId?: string;
  escrow?: unknown;
}

export interface MilestoneFlags {
  approved?: boolean;
  released?: boolean;
  disputed?: boolean;
  resolved?: boolean;
}

export interface EscrowMilestone {
  description: string;
  amount: number;
  status?: string;
  evidence?: string;
  flags?: MilestoneFlags;
  receiver?: string;
}

export interface EscrowInfo {
  contractId: string;
  type?: string;
  engagementId?: string;
  title?: string;
  description?: string;
  milestones: EscrowMilestone[];
  balance?: number;
  roles?: Record<string, string>;
  isActive?: boolean;
}
