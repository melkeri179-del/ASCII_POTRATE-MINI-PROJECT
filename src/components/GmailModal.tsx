import React, { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  X,
  Send,
  Inbox,
  RefreshCw,
  LogOut,
  Search,
  Image as ImageIcon,
  Check,
  AlertTriangle,
} from 'lucide-react';
import {
  fetchGmailAttachmentUrl,
  GmailMessageSummary,
  listGmailMessages,
  sendPortraitEmail,
} from '../lib/gmailApi';
import { clearAccessToken, googleSignIn } from '../lib/gmailAuth';

interface GmailModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  accessToken: string | null;
  needsAuth: boolean;
  onAuthSuccess: (user: User, token: string) => void;
  onAuthReset: () => void;
  getPortraitPngDataUrl: () => string | null;
  getPortraitAsciiText: () => string;
  onLoadImageFromGmail: (blobUrl: string) => void;
}

type GmailTab = 'send' | 'inbox';

export const GmailModal: React.FC<GmailModalProps> = ({
  open,
  onClose,
  user,
  accessToken,
  needsAuth,
  onAuthSuccess,
  onAuthReset,
  getPortraitPngDataUrl,
  getPortraitAsciiText,
  onLoadImageFromGmail,
}) => {
  const [activeTab, setActiveTab] = useState<GmailTab>('send');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Compose state
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('Living ASCII Portrait');
  const [messageBody, setMessageBody] = useState(
    'Shared from Living ASCII Portrait.'
  );
  const [includeAsciiText, setIncludeAsciiText] = useState(true);
  const [confirmingSend, setConfirmingSend] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  // Inbox state
  const [searchQuery, setSearchQuery] = useState('has:attachment');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [isLoadingInbox, setIsLoadingInbox] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [loadingAttachmentId, setLoadingAttachmentId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setConfirmingSend(false);
      setSendSuccess(null);
      setSendError(null);
      setAuthError(null);
    }
  }, [open]);

  const loadInbox = useCallback(async () => {
    if (!accessToken) return;
    setIsLoadingInbox(true);
    setInboxError(null);
    try {
      const items = await listGmailMessages(accessToken, searchQuery, 12);
      setMessages(items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Gmail messages.';
      if (msg.includes('(401)')) {
        clearAccessToken();
        onAuthReset();
      }
      setInboxError(msg);
    } finally {
      setIsLoadingInbox(false);
    }
  }, [accessToken, searchQuery, onAuthReset]);

  useEffect(() => {
    if (open && activeTab === 'inbox' && accessToken && messages.length === 0) {
      loadInbox();
    }
  }, [open, activeTab, accessToken, messages.length, loadInbox]);

  if (!open) return null;

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const res = await googleSignIn();
      onAuthSuccess(res.user, res.accessToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in failed. Please try again.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    setSendError(null);
    setSendSuccess(null);
    if (!toEmail.trim() || !toEmail.includes('@')) {
      setSendError('Please enter a valid recipient email address.');
      return;
    }
    setConfirmingSend(true);
  };

  const handleConfirmSend = async () => {
    if (!accessToken) {
      onAuthReset();
      setConfirmingSend(false);
      return;
    }
    const pngDataUrl = getPortraitPngDataUrl();
    if (!pngDataUrl) {
      setSendError('Portrait canvas is not ready yet.');
      setConfirmingSend(false);
      return;
    }

    setIsSending(true);
    setSendError(null);
    try {
      const asciiArt = includeAsciiText ? getPortraitAsciiText() : undefined;
      await sendPortraitEmail({
        accessToken,
        to: toEmail,
        subject,
        messageBody,
        pngDataUrl,
        asciiArt,
      });
      setConfirmingSend(false);
      setSendSuccess(`Portrait sent to ${toEmail.trim()}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send email.';
      if (msg.includes('(401)')) {
        clearAccessToken();
        onAuthReset();
      }
      setSendError(msg);
      setConfirmingSend(false);
    } finally {
      setIsSending(false);
    }
  };

  const handleUseAttachment = async (
    messageId: string,
    attachmentId: string,
    mimeType: string
  ) => {
    if (!accessToken) {
      onAuthReset();
      return;
    }
    setLoadingAttachmentId(attachmentId);
    setInboxError(null);
    try {
      const url = await fetchGmailAttachmentUrl(
        accessToken,
        messageId,
        attachmentId,
        mimeType
      );
      onLoadImageFromGmail(url);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load attachment.';
      if (msg.includes('(401)')) {
        clearAccessToken();
        onAuthReset();
      }
      setInboxError(msg);
    } finally {
      setLoadingAttachmentId(null);
    }
  };

  const showSignIn = needsAuth || !accessToken;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gmail Integration"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
    >
      <div className="relative w-full max-w-lg bg-zinc-950 border border-white/15 rounded-2xl shadow-2xl overflow-hidden text-zinc-100">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white tracking-tight">
              Gmail Studio
            </h2>
            {user?.email && !showSignIn && (
              <p className="text-xs text-zinc-400 truncate mt-0.5">{user.email}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!showSignIn && (
              <button
                type="button"
                onClick={onAuthReset}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white hover:bg-white/8 rounded-lg transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gmail dialog"
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/8 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Auth Gate */}
        {showSignIn ? (
          <div className="p-6 flex flex-col items-center text-center gap-4">
            <p className="text-sm text-zinc-300 max-w-sm leading-relaxed">
              Connect your Google account to email your Living ASCII Portrait directly
              via Gmail or import portrait photos from your inbox.
            </p>
            {authError && (
              <p className="text-xs text-red-300 bg-red-950/60 border border-red-500/30 px-3 py-2 rounded-lg w-full">
                {authError}
              </p>
            )}
            <button
              type="button"
              disabled={isLoggingIn}
              onClick={handleSignIn}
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
                  {isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          </div>
        ) : (
          <div className="p-5 flex flex-col gap-4">
            {/* Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-white/5 rounded-lg border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('send')}
                className={`flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === 'send'
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Send Portrait</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('inbox')}
                className={`flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === 'inbox'
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Inbox className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Inbox Photos</span>
              </button>
            </div>

            {/* Tab 1: Send Portrait */}
            {activeTab === 'send' && (
              <>
                {confirmingSend ? (
                  <div className="p-4 bg-white/5 border border-white/15 rounded-xl flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <AlertTriangle
                        className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="text-xs leading-relaxed text-zinc-200">
                        <p className="font-medium text-white mb-1">
                          Confirm sending email via Gmail?
                        </p>
                        <p className="text-zinc-400">
                          Recipient: <span className="text-zinc-200">{toEmail.trim()}</span>
                        </p>
                        <p className="text-zinc-400">
                          Subject: <span className="text-zinc-200">{subject.trim() || 'Living ASCII Portrait'}</span>
                        </p>
                        <p className="text-zinc-400">
                          Attachments:{' '}
                          <span className="text-zinc-200">
                            living-portrait.png{includeAsciiText ? ' + ASCII text art' : ''}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => setConfirmingSend(false)}
                        className="px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/8 rounded-lg transition-colors whitespace-nowrap"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={handleConfirmSend}
                        className="px-4 py-2 text-xs font-medium text-black bg-white hover:bg-zinc-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        {isSending ? 'Sending...' : 'Confirm & Send'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleRequestSend} className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-zinc-400">To</span>
                      <input
                        type="email"
                        required
                        value={toEmail}
                        onChange={(e) => setToEmail(e.target.value)}
                        placeholder="friend@example.com"
                        className="w-full px-3 py-2 text-xs bg-white/5 border border-white/12 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/40"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-zinc-400">Subject</span>
                      <input
                        type="text"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white/5 border border-white/12 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/40"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-zinc-400">Message</span>
                      <textarea
                        rows={3}
                        value={messageBody}
                        onChange={(e) => setMessageBody(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white/5 border border-white/12 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/40 resize-none"
                      />
                    </label>

                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeAsciiText}
                        onChange={(e) => setIncludeAsciiText(e.target.checked)}
                        className="rounded border-white/20 bg-white/10 accent-white"
                      />
                      <span>Include monospace ASCII art in email body</span>
                    </label>

                    {sendError && (
                      <p className="text-xs text-red-300 bg-red-950/60 border border-red-500/30 px-3 py-2 rounded-lg">
                        {sendError}
                      </p>
                    )}

                    {sendSuccess && (
                      <p className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-950/60 border border-emerald-500/30 px-3 py-2 rounded-lg">
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{sendSuccess}</span>
                      </p>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <span className="text-xs text-zinc-500">
                        Attaches living-portrait.png
                      </span>
                      <button
                        type="submit"
                        className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-black bg-white hover:bg-zinc-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Send Email</span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}

            {/* Tab 2: Inbox Photos */}
            {activeTab === 'inbox' && (
              <div className="flex flex-col gap-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadInbox();
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search
                      className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Gmail (e.g. has:attachment)"
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white/5 border border-white/12 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/40"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isLoadingInbox}
                    aria-label="Refresh inbox"
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 hover:text-white bg-white/8 hover:bg-white/12 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isLoadingInbox ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Search</span>
                  </button>
                </form>

                {inboxError && (
                  <p className="text-xs text-red-300 bg-red-950/60 border border-red-500/30 px-3 py-2 rounded-lg">
                    {inboxError}
                  </p>
                )}

                <div className="max-h-72 overflow-y-auto flex flex-col gap-2 pr-1">
                  {isLoadingInbox && messages.length === 0 ? (
                    <p className="text-xs text-zinc-400 text-center py-8">
                      Loading messages from Gmail...
                    </p>
                  ) : messages.length === 0 ? (
                    <p className="text-xs text-zinc-400 text-center py-8">
                      No messages matched your query.
                    </p>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className="p-3 bg-white/4 border border-white/10 rounded-xl flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white truncate">
                              {msg.subject}
                            </p>
                            <p className="text-xs text-zinc-400 truncate mt-0.5">
                              {msg.from}
                            </p>
                          </div>
                        </div>

                        {msg.attachments.length > 0 ? (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {msg.attachments.map((att) => (
                              <button
                                key={att.attachmentId}
                                type="button"
                                disabled={loadingAttachmentId === att.attachmentId}
                                onClick={() =>
                                  handleUseAttachment(
                                    msg.id,
                                    att.attachmentId,
                                    att.mimeType
                                  )
                                }
                                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-black bg-white hover:bg-zinc-200 rounded-md transition-colors whitespace-nowrap disabled:opacity-60"
                              >
                                <ImageIcon className="w-3 h-3" aria-hidden="true" />
                                <span className="max-w-[180px] truncate">
                                  {loadingAttachmentId === att.attachmentId
                                    ? 'Loading...'
                                    : `Render ${att.filename}`}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-zinc-500 line-clamp-1">
                            {msg.snippet || 'No image attachments'}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
