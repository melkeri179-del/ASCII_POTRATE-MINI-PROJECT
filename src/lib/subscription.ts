import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AsciiSettings,
  ColorMode,
  GlyphPresetId,
  RenderMode,
} from '../types/ascii';

export type SubscriptionPlanId = 'free' | 'rupee' | 'pro' | 'ultra';
export type SubscriptionCurrency = 'USD' | 'INR';
export type BillingCycle = 'monthly' | 'annual';
export type SubscriptionStatus = 'active' | 'canceled';
export type InvoiceAction =
  | 'subscribe'
  | 'upgrade'
  | 'downgrade'
  | 'cancel'
  | 'reactivate';

export const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const MAX_ID_LENGTH = 128;
export const MAX_PRESET_NAME_LENGTH = 48;

export interface SubscriptionPlanSpec {
  id: SubscriptionPlanId;
  name: string;
  tagline: string;
  currency: SubscriptionCurrency;
  monthlyPriceCents: number;
  annualPriceCents: number;
  exportScale: 1 | 2 | 4;
  cloudPresets: boolean;
  signaturePresets: boolean;
  badgeLabel: string;
  features: string[];
  highlighted?: boolean;
}

export const PLAN_CATALOG: Record<SubscriptionPlanId, SubscriptionPlanSpec> = {
  free: {
    id: 'free',
    name: 'Starter',
    tagline: 'Essential real-time ASCII portrait studio.',
    currency: 'USD',
    monthlyPriceCents: 0,
    annualPriceCents: 0,
    exportScale: 1,
    cloudPresets: false,
    signaturePresets: false,
    badgeLabel: 'Starter',
    features: [
      'Color Dots & 5 ASCII glyph density ramps',
      'CRT scanlines, mirror & bloom shader',
      'Live camera & Web Audio Sound Reactive mode',
      'Standard 1x PNG export & 3D Relief Stage',
    ],
  },
  rupee: {
    id: 'rupee',
    name: '1 Rupee Pass',
    tagline: 'Instant ₹1 creator pass with HD export & presets.',
    currency: 'INR',
    monthlyPriceCents: 100,
    annualPriceCents: 1000,
    exportScale: 2,
    cloudPresets: true,
    signaturePresets: true,
    badgeLabel: '₹1 Pass',
    features: [
      'Everything in Starter',
      '2x Retina HD PNG portrait export',
      'Signature Studio Presets unlocked',
      'Cloud-synced custom presets in Firestore',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Studio Pro',
    tagline: 'High-res exports & cloud-synced portrait presets.',
    currency: 'USD',
    monthlyPriceCents: 1200,
    annualPriceCents: 11500,
    exportScale: 2,
    cloudPresets: true,
    signaturePresets: true,
    badgeLabel: 'Pro',
    highlighted: true,
    features: [
      'Everything in Starter',
      '2x Retina HD PNG portrait export',
      'Cloud-synced custom presets in Firestore',
      'Curated Signature Studio Presets',
    ],
  },
  ultra: {
    id: 'ultra',
    name: 'Creator Ultra',
    tagline: 'Master-grade 4K prints & commercial studio tier.',
    currency: 'USD',
    monthlyPriceCents: 2900,
    annualPriceCents: 27800,
    exportScale: 4,
    cloudPresets: true,
    signaturePresets: true,
    badgeLabel: 'Ultra',
    features: [
      'Everything in Studio Pro',
      '4x Master Print-Ready PNG export',
      'Unlimited cloud preset slots & priority studio badge',
      'Commercial usage rights for exported works',
    ],
  },
};

export const PLAN_ORDER: SubscriptionPlanId[] = ['free', 'rupee', 'pro', 'ultra'];

export interface UserSubscription {
  userId: string;
  planId: SubscriptionPlanId;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  cancelAtPeriodEnd: boolean;
  priceCents: number;
  currency: SubscriptionCurrency;
  periodMonths: 1 | 12;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SubscriptionInvoice {
  invoiceId: string;
  userId: string;
  planId: SubscriptionPlanId;
  billingCycle: BillingCycle;
  action: InvoiceAction;
  amountCents: number;
  currency: SubscriptionCurrency;
  status: 'paid' | 'void';
  createdAtMs: number;
}

export interface StudioPresetRecord {
  presetId: string;
  userId: string;
  name: string;
  renderMode: RenderMode;
  colorMode: ColorMode;
  glyphPreset: GlyphPresetId;
  cellSize: number;
  bloomIntensity: number;
  motionTrail: number;
  scanlines: boolean;
  mirror: boolean;
  invert: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CuratedPreset {
  id: string;
  name: string;
  description: string;
  patch: Partial<AsciiSettings>;
}

export const CURATED_PRO_PRESETS: CuratedPreset[] = [
  {
    id: 'phosphor_terminal',
    name: 'Phosphor CRT',
    description: 'High-contrast detailed glyphs with crisp scanlines & bloom.',
    patch: {
      renderMode: 'ascii',
      glyphPreset: 'detailed',
      colorMode: 'cool',
      cellSize: 8,
      contrast: 1.42,
      bloomIntensity: 1.15,
      glow: true,
      scanlines: true,
      motionTrail: 0.45,
    },
  },
  {
    id: 'liquid_ghost',
    name: 'Liquid Ghost',
    description: 'Silky chromatic dot trails with deep motion persistence.',
    patch: {
      renderMode: 'dots',
      colorMode: 'chromatic',
      cellSize: 9,
      contrast: 1.28,
      bloomIntensity: 1.3,
      glow: true,
      scanlines: false,
      motionTrail: 0.84,
    },
  },
  {
    id: 'amber_cinema',
    name: 'Amber Cinema',
    description: 'Warm monochrome filmic blocks with soft halo glow.',
    patch: {
      renderMode: 'ascii',
      glyphPreset: 'blocky',
      colorMode: 'warm',
      cellSize: 10,
      contrast: 1.35,
      bloomIntensity: 0.95,
      glow: true,
      scanlines: true,
      motionTrail: 0.55,
    },
  },
  {
    id: 'binary_matrix',
    name: 'Binary Matrix',
    description: 'Minimal 0/1 stream tuned for crisp true-color highlights.',
    patch: {
      renderMode: 'ascii',
      glyphPreset: 'binary',
      colorMode: 'original',
      cellSize: 8,
      contrast: 1.45,
      bloomIntensity: 1.05,
      glow: true,
      scanlines: true,
      motionTrail: 0.62,
    },
  },
];

export function getCanonicalPriceCents(
  planId: SubscriptionPlanId,
  billingCycle: BillingCycle
): number {
  const spec = PLAN_CATALOG[planId];
  return billingCycle === 'annual' ? spec.annualPriceCents : spec.monthlyPriceCents;
}

export function formatPrice(
  minorUnits: number,
  currency: SubscriptionCurrency = 'USD'
): string {
  const symbol = currency === 'INR' ? '₹' : '$';
  if (minorUnits === 0) return `${symbol}0`;
  const major = minorUnits / 100;
  return Number.isInteger(major)
    ? `${symbol}${major}`
    : `${symbol}${major.toFixed(2)}`;
}

export function isPaidTierActive(sub: UserSubscription | null): boolean {
  if (!sub) return false;
  return (
    sub.status === 'active' &&
    (sub.planId === 'rupee' || sub.planId === 'pro' || sub.planId === 'ultra')
  );
}

export function getEffectivePlanId(sub: UserSubscription | null): SubscriptionPlanId {
  if (!sub || sub.status !== 'active') return 'free';
  return sub.planId;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  return Date.now();
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, MAX_ID_LENGTH);
  return cleaned || `id_${Date.now()}`;
}

function assertValidUserId(userId: string): string {
  if (!userId || userId.length > MAX_ID_LENGTH || !VALID_ID_REGEX.test(userId)) {
    throw new Error('Invalid authenticated user identifier.');
  }
  return userId;
}

function generateDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

export function subscribeToUserSubscription(
  userId: string,
  onUpdate: (sub: UserSubscription | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const validUid = assertValidUserId(userId);
  const path = `subscriptions/${validUid}`;
  const subRef = doc(db, 'subscriptions', validUid);

  return onSnapshot(
    subRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate(null);
        return;
      }
      const data = snapshot.data();
      onUpdate({
        userId: String(data.userId || validUid),
        planId: (data.planId as SubscriptionPlanId) || 'free',
        billingCycle: (data.billingCycle as BillingCycle) || 'monthly',
        status: (data.status as SubscriptionStatus) || 'active',
        cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
        priceCents: Number(data.priceCents ?? 0),
        currency: data.currency === 'INR' ? 'INR' : 'USD',
        periodMonths: data.periodMonths === 12 ? 12 : 1,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export function subscribeToInvoices(
  userId: string,
  onUpdate: (invoices: SubscriptionInvoice[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const validUid = assertValidUserId(userId);
  const path = `subscriptions/${validUid}/invoices`;
  const q = query(
    collection(db, 'subscriptions', validUid, 'invoices'),
    where('userId', '==', validUid),
    limit(25)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SubscriptionInvoice[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          invoiceId: String(d.invoiceId || docSnap.id),
          userId: String(d.userId || validUid),
          planId: (d.planId as SubscriptionPlanId) || 'free',
          billingCycle: (d.billingCycle as BillingCycle) || 'monthly',
          action: (d.action as InvoiceAction) || 'subscribe',
          amountCents: Number(d.amountCents ?? 0),
          currency: d.currency === 'INR' ? 'INR' : 'USD',
          status: d.status === 'void' ? 'void' : 'paid',
          createdAtMs: toMillis(d.createdAt),
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export function subscribeToSavedPresets(
  userId: string,
  onUpdate: (presets: StudioPresetRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const validUid = assertValidUserId(userId);
  const path = `subscriptions/${validUid}/presets`;
  const q = query(
    collection(db, 'subscriptions', validUid, 'presets'),
    where('userId', '==', validUid),
    limit(30)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StudioPresetRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          presetId: String(d.presetId || docSnap.id),
          userId: String(d.userId || validUid),
          name: String(d.name || 'Untitled Preset'),
          renderMode: (d.renderMode as RenderMode) || 'dots',
          colorMode: (d.colorMode as ColorMode) || 'chromatic',
          glyphPreset: (d.glyphPreset as GlyphPresetId) || 'standard',
          cellSize: Number(d.cellSize ?? 9),
          bloomIntensity: Number(d.bloomIntensity ?? 1.0),
          motionTrail: Number(d.motionTrail ?? 0.6),
          scanlines: Boolean(d.scanlines),
          mirror: Boolean(d.mirror),
          invert: Boolean(d.invert),
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        };
      });
      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function changeSubscriptionPlan(
  userId: string,
  currentSub: UserSubscription | null,
  nextPlanId: SubscriptionPlanId,
  billingCycle: BillingCycle
): Promise<void> {
  const validUid = assertValidUserId(userId);
  const priceCents = getCanonicalPriceCents(nextPlanId, billingCycle);
  const currency = PLAN_CATALOG[nextPlanId].currency;
  const periodMonths = billingCycle === 'annual' ? 12 : 1;
  const subPath = `subscriptions/${validUid}`;
  const subRef = doc(db, 'subscriptions', validUid);

  const invoiceId = generateDocId('inv');
  const invoiceRef = doc(db, 'subscriptions', validUid, 'invoices', invoiceId);

  let action: InvoiceAction = 'subscribe';
  if (currentSub) {
    const prevIdx = PLAN_ORDER.indexOf(currentSub.planId);
    const nextIdx = PLAN_ORDER.indexOf(nextPlanId);
    if (nextIdx > prevIdx) action = 'upgrade';
    else if (nextIdx < prevIdx) action = 'downgrade';
    else action = currentSub.status === 'canceled' ? 'reactivate' : 'subscribe';
  }

  const batch = writeBatch(db);
  if (!currentSub) {
    batch.set(subRef, {
      userId: validUid,
      planId: nextPlanId,
      billingCycle,
      status: 'active',
      cancelAtPeriodEnd: false,
      priceCents,
      currency,
      periodMonths,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(subRef, {
      planId: nextPlanId,
      billingCycle,
      status: 'active',
      cancelAtPeriodEnd: false,
      priceCents,
      currency,
      periodMonths,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(invoiceRef, {
    invoiceId,
    userId: validUid,
    planId: nextPlanId,
    billingCycle,
    action,
    amountCents: priceCents,
    currency,
    status: 'paid',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, subPath);
  }
}

export async function cancelSubscription(
  userId: string,
  currentSub: UserSubscription
): Promise<void> {
  const validUid = assertValidUserId(userId);
  const subPath = `subscriptions/${validUid}`;
  const subRef = doc(db, 'subscriptions', validUid);
  const invoiceId = generateDocId('inv');
  const invoiceRef = doc(db, 'subscriptions', validUid, 'invoices', invoiceId);

  const batch = writeBatch(db);
  batch.update(subRef, {
    status: 'canceled',
    cancelAtPeriodEnd: true,
    updatedAt: serverTimestamp(),
  });
  batch.set(invoiceRef, {
    invoiceId,
    userId: validUid,
    planId: currentSub.planId,
    billingCycle: currentSub.billingCycle,
    action: 'cancel',
    amountCents: 0,
    currency: currentSub.currency,
    status: 'void',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, subPath);
  }
}

export async function reactivateSubscription(
  userId: string,
  currentSub: UserSubscription
): Promise<void> {
  const validUid = assertValidUserId(userId);
  const subPath = `subscriptions/${validUid}`;
  const subRef = doc(db, 'subscriptions', validUid);
  const invoiceId = generateDocId('inv');
  const invoiceRef = doc(db, 'subscriptions', validUid, 'invoices', invoiceId);

  const batch = writeBatch(db);
  batch.update(subRef, {
    status: 'active',
    cancelAtPeriodEnd: false,
    updatedAt: serverTimestamp(),
  });
  batch.set(invoiceRef, {
    invoiceId,
    userId: validUid,
    planId: currentSub.planId,
    billingCycle: currentSub.billingCycle,
    action: 'reactivate',
    amountCents: 0,
    currency: currentSub.currency,
    status: 'paid',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, subPath);
  }
}

export async function saveStudioPreset(
  userId: string,
  rawName: string,
  settings: AsciiSettings
): Promise<void> {
  const validUid = assertValidUserId(userId);
  const trimmedName = rawName.trim().slice(0, MAX_PRESET_NAME_LENGTH);
  if (!trimmedName) {
    throw new Error('Preset name cannot be empty.');
  }

  const presetId = generateDocId('preset');
  const path = `subscriptions/${validUid}/presets/${presetId}`;
  const presetRef = doc(db, 'subscriptions', validUid, 'presets', presetId);

  const cellSize = Math.min(16, Math.max(6, Math.round(settings.cellSize)));
  const bloomIntensity = Math.min(
    1.5,
    Math.max(0, Number((settings.glow ? settings.bloomIntensity : 0).toFixed(2)))
  );
  const motionTrail = Math.min(
    0.94,
    Math.max(0, Number(settings.motionTrail.toFixed(2)))
  );

  try {
    await setDoc(presetRef, {
      presetId,
      userId: validUid,
      name: trimmedName,
      renderMode: settings.renderMode,
      colorMode: settings.colorMode,
      glyphPreset: settings.glyphPreset,
      cellSize,
      bloomIntensity,
      motionTrail,
      scanlines: Boolean(settings.scanlines),
      mirror: Boolean(settings.mirror),
      invert: Boolean(settings.invert),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStudioPreset(
  userId: string,
  presetId: string
): Promise<void> {
  const validUid = assertValidUserId(userId);
  if (!presetId || presetId.length > MAX_ID_LENGTH || !VALID_ID_REGEX.test(presetId)) {
    throw new Error('Invalid preset identifier.');
  }
  const path = `subscriptions/${validUid}/presets/${presetId}`;
  const presetRef = doc(db, 'subscriptions', validUid, 'presets', presetId);

  try {
    await deleteDoc(presetRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
