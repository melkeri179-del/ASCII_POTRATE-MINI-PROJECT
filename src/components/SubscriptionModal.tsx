import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Bookmark,
  Check,
  Crown,
  LogOut,
  Receipt,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  signInWithGoogleAccount,
  signOutFirebaseAccount,
} from '../lib/firebase';
import {
  BillingCycle,
  cancelSubscription,
  changeSubscriptionPlan,
  CURATED_PRO_PRESETS,
  deleteStudioPreset,
  formatPrice,
  getCanonicalPriceCents,
  getEffectivePlanId,
  isPaidTierActive,
  MAX_PRESET_NAME_LENGTH,
  PLAN_CATALOG,
  PLAN_ORDER,
  reactivateSubscription,
  saveStudioPreset,
  StudioPresetRecord,
  SubscriptionInvoice,
  SubscriptionPlanId,
  UserSubscription,
} from '../lib/subscription';
import { AsciiSettings } from '../types/ascii';

interface SubscriptionModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  authReady: boolean;
  subscription: UserSubscription | null;
  invoices: SubscriptionInvoice[];
  savedPresets: StudioPresetRecord[];
  currentSettings: AsciiSettings;
  onApplyPresetSettings: (patch: Partial<AsciiSettings>) => void;
}

type ModalTab = 'plans' | 'presets' | 'billing';

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  open,
  onClose,
  user,
  authReady,
  subscription,
  invoices,
  savedPresets,
  currentSettings,
  onApplyPresetSettings,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('plans');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [signingIn, setSigningIn] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<SubscriptionPlanId | null>(null);
  const [busyLifecycle, setBusyLifecycle] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [deletingPresetId, setDeletingPresetId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (subscription?.billingCycle) {
      setBillingCycle(subscription.billingCycle);
    }
  }, [subscription?.billingCycle]);

  useEffect(() => {
    if (!open) {
      setStatusMessage(null);
      setErrorMessage(null);
    }
  }, [open]);

  if (!open) return null;

  const effectivePlanId = getEffectivePlanId(subscription);
  const hasPaidAccess = isPaidTierActive(subscription);
  const isCanceled = subscription?.status === 'canceled';

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await signInWithGoogleAccount();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Google sign-in failed. Please try again.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await signOutFirebaseAccount();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to sign out cleanly.'
      );
    }
  };

  const handleSelectPlan = async (planId: SubscriptionPlanId) => {
    if (!user) return;
    setBusyPlanId(planId);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await changeSubscriptionPlan(user.uid, subscription, planId, billingCycle);
      const spec = PLAN_CATALOG[planId];
      setStatusMessage(
        `${spec.name} (${billingCycle}) is now active on your account.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to update subscription plan.'
      );
    } finally {
      setBusyPlanId(null);
    }
  };

  const handleCancelPlan = async () => {
    if (!user || !subscription || subscription.status !== 'active') return;
    setBusyLifecycle(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await cancelSubscription(user.uid, subscription);
      setStatusMessage('Subscription canceled. Paid perks have ended.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to cancel subscription.'
      );
    } finally {
      setBusyLifecycle(false);
    }
  };

  const handleReactivatePlan = async () => {
    if (!user || !subscription || subscription.status !== 'canceled') return;
    setBusyLifecycle(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await reactivateSubscription(user.uid, subscription);
      setStatusMessage(
        `${PLAN_CATALOG[subscription.planId].name} subscription reactivated.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to reactivate subscription.'
      );
    } finally {
      setBusyLifecycle(false);
    }
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !hasPaidAccess) return;
    const trimmed = presetName.trim();
    if (!trimmed) {
      setErrorMessage('Enter a preset name before saving.');
      return;
    }

    setSavingPreset(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await saveStudioPreset(user.uid, trimmed, currentSettings);
      setPresetName('');
      setStatusMessage(`Saved preset "${trimmed}" to your cloud studio.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save cloud preset.'
      );
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    if (!user) return;
    setDeletingPresetId(presetId);
    setErrorMessage(null);
    try {
      await deleteStudioPreset(user.uid, presetId);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to delete preset.'
      );
    } finally {
      setDeletingPresetId(null);
    }
  };

  const handleApplyCloudPreset = (preset: StudioPresetRecord) => {
    onApplyPresetSettings({
      renderMode: preset.renderMode,
      colorMode: preset.colorMode,
      glyphPreset: preset.glyphPreset,
      cellSize: preset.cellSize,
      glow: preset.bloomIntensity > 0,
      bloomIntensity:
        preset.bloomIntensity > 0 ? preset.bloomIntensity : currentSettings.bloomIntensity,
      motionTrail: preset.motionTrail,
      scanlines: preset.scanlines,
      mirror: preset.mirror,
      invert: preset.invert,
    });
    setStatusMessage(`Applied "${preset.name}" to the portrait canvas.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Subscription & Studio Pro"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85"
    >
      <div className="relative w-full max-w-5xl max-h-[90vh] flex flex-col bg-zinc-950 border border-white/15 rounded-2xl shadow-2xl overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
              <Crown className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white tracking-tight">
                  Studio Membership
                </h2>
                <span
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md border ${
                    effectivePlanId === 'ultra'
                      ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                      : effectivePlanId === 'pro'
                        ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                        : effectivePlanId === 'rupee'
                          ? 'bg-violet-500/20 border-violet-400/40 text-violet-200'
                          : 'bg-white/8 border-white/15 text-zinc-300'
                  }`}
                >
                  {PLAN_CATALOG[effectivePlanId].name}
                </span>
              </div>
              <p className="text-xs text-zinc-400 truncate mt-0.5">
                {user?.email
                  ? `Signed in as ${user.email}`
                  : 'Sign in with Google to sync your subscription and cloud presets'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user && (
              <button
                type="button"
                onClick={handleSignOut}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white hover:bg-white/8 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close subscription dialog"
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/8 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 pb-0 border-b border-white/10 flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'plans'
                ? 'border-white text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Plans</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('presets')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'presets'
                ? 'border-white text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Studio Presets</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('billing')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'billing'
                ? 'border-white text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Billing History</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-5">
          {errorMessage && (
            <div
              role="alert"
              className="px-4 py-2.5 text-xs text-red-200 bg-red-950/70 border border-red-500/35 rounded-xl"
            >
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div className="flex items-center gap-2 px-4 py-2.5 text-xs text-emerald-200 bg-emerald-950/60 border border-emerald-500/35 rounded-xl">
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {!authReady ? (
            <p className="text-xs text-zinc-400 py-10 text-center">
              Checking account status...
            </p>
          ) : !user ? (
            <div className="p-8 rounded-2xl bg-white/4 border border-white/10 flex flex-col items-center text-center gap-4">
              <Crown className="w-7 h-7 text-amber-300" aria-hidden="true" />
              <div className="max-w-md">
                <h3 className="text-sm font-semibold text-white">
                  Sign in to manage your Studio subscription
                </h3>
                <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                  Your active tier, Retina/4K PNG export scale, billing history, and
                  cloud-synced ASCII portrait presets are stored securely in your
                  account.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {signingIn ? 'Signing in...' : 'Continue with Google'}
                  </span>
                </div>
              </button>
            </div>
          ) : (
            <>
              {/* TAB 1: PLANS */}
              {activeTab === 'plans' && (
                <div className="flex flex-col gap-5">
                  {/* Billing Cadence & Lifecycle Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center p-1 bg-white/5 border border-white/10 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setBillingCycle('monthly')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          billingCycle === 'monthly'
                            ? 'bg-white text-black'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        Monthly
                      </button>
                      <button
                        type="button"
                        onClick={() => setBillingCycle('annual')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          billingCycle === 'annual'
                            ? 'bg-white text-black'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        <span>Annual</span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] rounded ${
                            billingCycle === 'annual'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          Save 20%
                        </span>
                      </button>
                    </div>

                    {subscription && subscription.planId !== 'free' && (
                      <div className="flex items-center gap-2">
                        {isCanceled ? (
                          <button
                            type="button"
                            disabled={busyLifecycle}
                            onClick={handleReactivatePlan}
                            className="px-3 py-1.5 text-xs font-medium text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 rounded-lg transition-colors disabled:opacity-50"
                          >
                            {busyLifecycle
                              ? 'Reactivating...'
                              : `Reactivate ${PLAN_CATALOG[subscription.planId].name}`}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyLifecycle}
                            onClick={handleCancelPlan}
                            className="px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-red-200 bg-white/5 hover:bg-red-950/50 border border-white/10 hover:border-red-500/30 rounded-lg transition-colors disabled:opacity-50"
                          >
                            {busyLifecycle ? 'Canceling...' : 'Cancel Paid Plan'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Plan Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {PLAN_ORDER.map((planId) => {
                      const plan = PLAN_CATALOG[planId];
                      const priceCents = getCanonicalPriceCents(planId, billingCycle);
                      const isCurrentExact =
                        subscription?.status === 'active' &&
                        subscription.planId === planId &&
                        subscription.billingCycle === billingCycle;
                      const isCurrentTierDifferentCycle =
                        subscription?.status === 'active' &&
                        subscription.planId === planId &&
                        subscription.billingCycle !== billingCycle;
                      const isDefaultFree = !subscription && planId === 'free';
                      const isBusy = busyPlanId === planId;

                      return (
                        <div
                          key={planId}
                          className={`flex flex-col justify-between p-5 rounded-xl border transition-colors ${
                            plan.highlighted
                              ? 'bg-sky-500/8 border-sky-400/35'
                              : planId === 'rupee'
                                ? 'bg-violet-500/8 border-violet-400/35'
                                : 'bg-white/4 border-white/10'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-semibold text-white">
                                {plan.name}
                              </h3>
                              {(isCurrentExact || isDefaultFree) && (
                                <span className="px-2 py-0.5 text-[10px] font-medium bg-white/15 text-white rounded">
                                  Active
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                              {plan.tagline}
                            </p>

                            <div className="mt-4 flex items-baseline gap-1">
                              <span className="text-2xl font-semibold text-white tabular-nums">
                                {formatPrice(priceCents, plan.currency)}
                              </span>
                              <span className="text-xs text-zinc-400">
                                /{billingCycle === 'annual' ? 'year' : 'month'}
                              </span>
                            </div>

                            <ul className="mt-4 flex flex-col gap-2">
                              {plan.features.map((feat) => (
                                <li
                                  key={feat}
                                  className="flex items-start gap-2 text-xs text-zinc-300"
                                >
                                  <Check
                                    className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                  <span>{feat}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="mt-5 pt-4 border-t border-white/10">
                            <button
                              type="button"
                              disabled={isBusy || isCurrentExact || isDefaultFree}
                              onClick={() => handleSelectPlan(planId)}
                              className={`w-full py-2 px-3 text-xs font-medium rounded-lg transition-colors ${
                                isCurrentExact || isDefaultFree
                                  ? 'bg-white/10 text-zinc-400 cursor-default'
                                  : plan.highlighted
                                    ? 'bg-white text-black hover:bg-zinc-200'
                                    : 'bg-white/12 text-white hover:bg-white/20'
                              } disabled:opacity-60`}
                            >
                              {isBusy
                                ? 'Updating...'
                                : isCurrentExact || isDefaultFree
                                  ? 'Current Plan'
                                  : isCurrentTierDifferentCycle
                                    ? `Switch to ${billingCycle === 'annual' ? 'Annual' : 'Monthly'}`
                                    : planId === 'free'
                                      ? 'Switch to Starter'
                                      : `Select ${plan.name}`}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 2: STUDIO PRESETS */}
              {activeTab === 'presets' && (
                <div className="flex flex-col gap-6">
                  {!hasPaidAccess && (
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/25 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-amber-200">
                          Paid pass required for Cloud Presets (starts at ₹1/month)
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Activate the 1 Rupee Pass, Studio Pro, or Creator Ultra to
                          unlock Signature Presets and sync custom looks to Firestore.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('plans')}
                        className="px-3.5 py-1.5 text-xs font-medium bg-white text-black hover:bg-zinc-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        View Plans
                      </button>
                    </div>
                  )}

                  {/* Curated Signature Presets */}
                  <div className="flex flex-col gap-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Signature Studio Presets
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {CURATED_PRO_PRESETS.map((preset) => (
                        <div
                          key={preset.id}
                          className="p-4 rounded-xl bg-white/4 border border-white/10 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white">
                              {preset.name}
                            </p>
                            <p className="text-xs text-zinc-400 mt-0.5">
                              {preset.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={!hasPaidAccess}
                            onClick={() => {
                              onApplyPresetSettings(preset.patch);
                              setStatusMessage(`Applied "${preset.name}".`);
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 disabled:bg-white/10 disabled:text-zinc-500 transition-colors whitespace-nowrap shrink-0"
                          >
                            {hasPaidAccess ? 'Apply' : 'Pro'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Save Current Settings to Firestore */}
                  <div className="flex flex-col gap-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Your Cloud Presets
                    </h3>
                    <form
                      onSubmit={handleSavePreset}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input
                        type="text"
                        maxLength={MAX_PRESET_NAME_LENGTH}
                        disabled={!hasPaidAccess || savingPreset}
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        placeholder={
                          hasPaidAccess
                            ? 'Name current portrait look (e.g. Neon Rain)'
                            : 'Upgrade to Studio Pro to save cloud presets'
                        }
                        className="flex-1 min-w-[200px] px-3 py-2 text-xs bg-white/5 border border-white/12 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/40 disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={!hasPaidAccess || savingPreset}
                        className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-white text-black hover:bg-zinc-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-40"
                      >
                        <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{savingPreset ? 'Saving...' : 'Save Current Look'}</span>
                      </button>
                    </form>

                    {savedPresets.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-4">
                        No saved cloud presets yet.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {savedPresets.map((preset) => (
                          <div
                            key={preset.presetId}
                            className="p-3.5 rounded-xl bg-white/4 border border-white/10 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-white truncate">
                                {preset.name}
                              </p>
                              <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
                                {preset.renderMode === 'dots'
                                  ? 'Color Dots'
                                  : `ASCII (${preset.glyphPreset})`}{' '}
                                · {preset.colorMode} · {preset.cellSize}px
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleApplyCloudPreset(preset)}
                                className="px-2.5 py-1.5 text-xs font-medium bg-white/12 hover:bg-white/20 text-white rounded-md transition-colors"
                              >
                                Apply
                              </button>
                              <button
                                type="button"
                                disabled={deletingPresetId === preset.presetId}
                                onClick={() => handleDeletePreset(preset.presetId)}
                                aria-label={`Delete preset ${preset.name}`}
                                className="p-1.5 text-zinc-400 hover:text-red-300 hover:bg-red-950/50 rounded-md transition-colors disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: BILLING HISTORY */}
              {activeTab === 'billing' && (
                <div className="flex flex-col gap-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Subscription Activity & Receipts
                  </h3>

                  {invoices.length === 0 ? (
                    <div className="p-8 rounded-xl bg-white/4 border border-white/10 text-center">
                      <p className="text-xs text-zinc-400">
                        No billing events recorded yet. Select a plan on the Plans tab
                        to start your membership.
                      </p>
                    </div>
                  ) : (
                    <div className="border border-white/10 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/10 bg-white/4 text-[11px] text-zinc-400">
                            <th className="py-2.5 px-4 font-medium">Date</th>
                            <th className="py-2.5 px-4 font-medium">Event</th>
                            <th className="py-2.5 px-4 font-medium">Plan</th>
                            <th className="py-2.5 px-4 font-medium">Amount</th>
                            <th className="py-2.5 px-4 font-medium text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/8 text-xs">
                          {invoices.map((inv) => (
                            <tr key={inv.invoiceId} className="hover:bg-white/3">
                              <td className="py-2.5 px-4 text-zinc-300 whitespace-nowrap">
                                {new Date(inv.createdAtMs).toLocaleDateString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })}
                              </td>
                              <td className="py-2.5 px-4 text-white capitalize">
                                {inv.action}
                              </td>
                              <td className="py-2.5 px-4 text-zinc-300">
                                {PLAN_CATALOG[inv.planId].name} ({inv.billingCycle})
                              </td>
                              <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-200">
                                {formatPrice(inv.amountCents, inv.currency)}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <span
                                  className={`px-2 py-0.5 text-[10px] font-medium rounded uppercase ${
                                    inv.status === 'paid'
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : 'bg-zinc-500/20 text-zinc-400'
                                  }`}
                                >
                                  {inv.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
