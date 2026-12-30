import React, { useEffect, useState } from 'react';
import { audioManager } from '../audio/audioManager';
import { inputManager } from '../input/inputManager';
import { useGameStore } from '../state/gameStore';
import { getStoryCharacter } from './characterRegistry';
import { useSanaCompanionStore } from '../companion/sanaCompanionStore';
import { useStoryStore } from './storyStore';
import { resolveLocalizedText } from './storyTypes';

type PhoneTab = 'messages' | 'contacts' | 'recents';

export const PhoneOverlay: React.FC = () => {
  const campaignMode = useStoryStore((s) => s.campaignMode);
  const completedChapters = useStoryStore((s) => s.completedChapters);
  const canUsePostCh1Phone =
    campaignMode === 'story' ||
    (campaignMode === 'free_roam' && completedChapters.includes('ch1_unknown_call'));
  const phoneOpen = useStoryStore((s) => s.phoneOpen);
  const setPhoneOpen = useStoryStore((s) => s.setPhoneOpen);
  const locale = useStoryStore((s) => s.locale);
  const incomingCall = useStoryStore((s) => s.incomingCall);
  const acceptIncomingCall = useStoryStore((s) => s.acceptIncomingCall);
  const declineIncomingCall = useStoryStore((s) => s.declineIncomingCall);
  const unreadByContact = useStoryStore((s) => s.unreadMessagesByContact);
  const markContactRead = useStoryStore((s) => s.markContactRead);
  const callbackContact = useStoryStore((s) => s.callbackContact);
  const callLogs = useStoryStore((s) => s.callLogs);
  const phoneNotification = useStoryStore((s) => s.phoneNotification);
  const dismissPhoneNotification = useStoryStore((s) => s.dismissPhoneNotification);
  const getCurrentChapter = useStoryStore((s) => s.getCurrentChapter);
  const getMessagesForContact = useStoryStore((s) => s.getMessagesForContact);
  const getTotalUnreadCount = useStoryStore((s) => s.getTotalUnreadCount);
  const activeCinematic = useStoryStore((s) => s.activeCinematic);
  const activeDialogue = useStoryStore((s) => s.activeDialogue);
  const storyCombat = useStoryStore((s) => s.storyCombat);

  const formattedClock = useGameStore((s) => s.clockDisplay.formatted);
  const setMapDestination = useGameStore((s) => s.setMapDestination);
  const phase = useGameStore((s) => s.phase);

  const [tab, setTab] = useState<PhoneTab>('messages');
  const [selectedContactId, setSelectedContactId] = useState<string>('contact_sana');

  const chapter = getCurrentChapter();

  // Auto-timeout ringing incoming call -> converts cleanly into missed call + recovery SMS
  useEffect(() => {
    if (!incomingCall) return;
    audioManager.playPhoneRing();
    const ringTimer = window.setInterval(() => {
      audioManager.playPhoneRing();
    }, 2400);
    const timeout = window.setTimeout(() => {
      declineIncomingCall(true);
    }, incomingCall.ringDurationSec * 1000);
    return () => {
      window.clearInterval(ringTimer);
      window.clearTimeout(timeout);
    };
  }, [incomingCall, declineIncomingCall]);

  // Play notification chime and auto-dismiss toast banner
  useEffect(() => {
    if (!phoneNotification) return;
    audioManager.playPhoneNotification();
    const t = window.setTimeout(() => dismissPhoneNotification(), 4800);
    return () => window.clearTimeout(t);
  }, [phoneNotification, dismissPhoneNotification]);

  // Keyboard shortcuts: P toggles phone, Y answers incoming call, N declines
  useEffect(() => {
    if (phase !== 'playing' || !canUsePostCh1Phone) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (activeCinematic || storyCombat.status === 'active') return;

      if (incomingCall && !activeDialogue) {
        if (e.code === 'KeyY') {
          e.preventDefault();
          inputManager.exitPointerLock();
          acceptIncomingCall();
          return;
        }
        if (e.code === 'KeyN') {
          e.preventDefault();
          declineIncomingCall(false);
          return;
        }
      }

      if (e.code === 'KeyP' && !e.repeat && !activeDialogue) {
        e.preventDefault();
        const next = !useStoryStore.getState().phoneOpen;
        if (next) inputManager.exitPointerLock();
        setPhoneOpen(next);
      } else if (e.code === 'Escape' && phoneOpen) {
        e.preventDefault();
        e.stopPropagation();
        setPhoneOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    phase,
    canUsePostCh1Phone,
    incomingCall,
    activeDialogue,
    activeCinematic,
    storyCombat.status,
    phoneOpen,
    acceptIncomingCall,
    declineIncomingCall,
    setPhoneOpen,
  ]);

  if (phase !== 'playing' || !canUsePostCh1Phone || !chapter) return null;

  const totalUnread = getTotalUnreadCount();
  const incomingContact = incomingCall
    ? chapter.contacts.find((c) => c.id === incomingCall.contactId)
    : null;
  const activeMessages = getMessagesForContact(selectedContactId);
  const selectedContact = chapter.contacts.find((c) => c.id === selectedContactId) ?? chapter.contacts[0];

  return (
    <>
      {/* Top-right compact Phone Status Chip when phone is closed */}
      {!phoneOpen && !activeCinematic && storyCombat.status !== 'active' && (
        <button
          type="button"
          className={`story-phone-chip ${totalUnread > 0 ? 'has-unread' : ''}`}
          onClick={() => {
            inputManager.exitPointerLock();
            setPhoneOpen(true);
          }}
          title="Open Phone [P]"
        >
          <span className="story-phone-chip-dot" />
          <span>{locale === 'hi' ? 'फ़ोन [P]' : 'Phone [P]'}</span>
          {totalUnread > 0 && <span className="story-phone-badge">{totalUnread}</span>}
        </button>
      )}

      {/* Non-intrusive SMS Notification Banner */}
      {phoneNotification && !phoneOpen && !incomingCall && !activeCinematic && (
        <div
          className="story-sms-banner"
          role="status"
          onClick={() => {
            if (phoneNotification.contactId) {
              setSelectedContactId(phoneNotification.contactId);
              markContactRead(phoneNotification.contactId);
            }
            setTab('messages');
            inputManager.exitPointerLock();
            setPhoneOpen(true);
            dismissPhoneNotification();
          }}
        >
          <div className="story-sms-banner-head">
            <span>{phoneNotification.title}</span>
            <span>{locale === 'hi' ? 'संदेश' : 'Message'}</span>
          </div>
          <div className="story-sms-banner-body">{phoneNotification.body}</div>
        </div>
      )}

      {/* Incoming Call Lock-Banner / Overlay */}
      {incomingCall && !activeCinematic && (
        <div className="story-incoming-call" role="alertdialog" aria-label="Incoming call">
          <div className="story-call-pulse" />
          <div className="story-call-meta">
            <span className="story-call-kicker">
              {locale === 'hi' ? 'इनकमिंग कॉल' : 'INCOMING CALL'}
            </span>
            <strong className="story-call-name">
              {incomingContact
                ? resolveLocalizedText(incomingContact.displayName, locale)
                : 'Unknown Number'}
            </strong>
            <span className="story-call-num">
              {incomingContact?.maskedNumber ?? '+91 ••••• •4819'}
            </span>
          </div>
          <div className="story-call-actions">
            <button
              type="button"
              className="story-call-btn decline"
              onClick={() => declineIncomingCall(false)}
            >
              {locale === 'hi' ? 'अस्वीकार [N]' : 'Decline [N]'}
            </button>
            <button
              type="button"
              className="story-call-btn accept"
              onClick={() => {
                inputManager.exitPointerLock();
                acceptIncomingCall();
              }}
            >
              {locale === 'hi' ? 'उठाएँ [Y]' : 'Answer [Y]'}
            </button>
          </div>
        </div>
      )}

      {/* Realistic Fictional Smartphone DOM Overlay */}
      {phoneOpen && (
        <div className="story-phone-backdrop" onClick={() => setPhoneOpen(false)}>
          <div
            className="story-phone-device"
            role="dialog"
            aria-modal="true"
            aria-label="Smartphone"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="story-phone-statusbar">
              <span>{formattedClock}</span>
              <span className="story-phone-island" />
              <span>4G · 84%</span>
            </div>

            <div className="story-phone-header">
              <div>
                <div className="story-phone-title">
                  {tab === 'messages'
                    ? locale === 'hi' ? 'संदेश' : 'Messages'
                    : tab === 'contacts'
                      ? locale === 'hi' ? 'संपर्क' : 'Contacts'
                      : locale === 'hi' ? 'कॉल लॉग' : 'Recents'}
                </div>
                <div className="story-phone-sub">
                  {resolveLocalizedText(getStoryCharacter('char_protagonist').displayName, locale)}
                </div>
              </div>
              <button
                type="button"
                className="aaa-text-btn"
                onClick={() => setPhoneOpen(false)}
              >
                Close [P]
              </button>
            </div>

            <div className="story-phone-tabs">
              <button
                type="button"
                className={`story-phone-tab ${tab === 'messages' ? 'active' : ''}`}
                onClick={() => setTab('messages')}
              >
                {locale === 'hi' ? 'चैट' : 'Chats'}
                {totalUnread > 0 ? ` (${totalUnread})` : ''}
              </button>
              <button
                type="button"
                className={`story-phone-tab ${tab === 'contacts' ? 'active' : ''}`}
                onClick={() => setTab('contacts')}
              >
                {locale === 'hi' ? 'संपर्क' : 'Contacts'}
              </button>
              <button
                type="button"
                className={`story-phone-tab ${tab === 'recents' ? 'active' : ''}`}
                onClick={() => setTab('recents')}
              >
                {locale === 'hi' ? 'कॉल' : 'Calls'}
              </button>
            </div>

            {tab === 'messages' && (
              <div className="story-phone-body">
                <div className="story-thread-pills">
                  {chapter.contacts.map((c) => {
                    const unread = unreadByContact[c.id] ?? 0;
                    const active = selectedContactId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`story-thread-pill ${active ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedContactId(c.id);
                          markContactRead(c.id);
                        }}
                      >
                        <span
                          className="story-avatar-dot"
                          style={{ background: c.avatarColor }}
                        />
                        <span>{resolveLocalizedText(c.displayName, locale).split(' ')[0]}</span>
                        {unread > 0 && <span className="story-pill-count">{unread}</span>}
                      </button>
                    );
                  })}
                </div>

                <div className="story-thread-header">
                  <span>{resolveLocalizedText(selectedContact.displayName, locale)}</span>
                  <button
                    type="button"
                    className="story-mini-call-btn"
                    onClick={() => {
                      audioManager.playUiConfirm();
                      if (
                        campaignMode === 'free_roam' &&
                        selectedContact.id === 'contact_sana' &&
                        completedChapters.includes('ch1_unknown_call')
                      ) {
                        const comp = useSanaCompanionStore.getState();
                        if (
                          comp.state === 'inactive' ||
                          comp.state === 'dismissed' ||
                          comp.state === 'waiting'
                        ) {
                          comp.recallCompanion();
                          setPhoneOpen(false);
                          useGameStore
                            .getState()
                            .showInteractionToast('Sana', 'Sana is coming to meet you from Main Gate.');
                          return;
                        }
                      }
                      callbackContact(selectedContact.id);
                    }}
                  >
                    {locale === 'hi' ? 'कॉल बैक' : 'Call'}
                  </button>
                </div>

                <div className="story-message-list">
                  {activeMessages.length === 0 ? (
                    <div className="story-phone-empty">
                      {locale === 'hi'
                        ? 'इस चैट में अभी कोई नया संदेश नहीं है।'
                        : 'No messages in this thread yet.'}
                    </div>
                  ) : (
                    activeMessages.map((m) => (
                      <div key={m.id} className={`story-msg-bubble ${m.sender}`}>
                        <p>{resolveLocalizedText(m.text, locale)}</p>
                        <div className="story-msg-meta">
                          <span>{m.timestampLabel}</span>
                          {m.waypoint && (
                            <button
                              type="button"
                              className="story-pin-btn"
                              onClick={() => {
                                setMapDestination({
                                  x: m.waypoint!.x,
                                  z: m.waypoint!.z,
                                  label: resolveLocalizedText(m.waypoint!.label, locale),
                                });
                                audioManager.playUiConfirm();
                              }}
                            >
                              {locale === 'hi' ? 'GPS पिन सेट करें' : 'Pin on Map'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === 'contacts' && (
              <div className="story-phone-body">
                {chapter.contacts.map((c) => (
                  <div key={c.id} className="story-contact-row">
                    <div className="story-contact-left">
                      <span className="story-avatar-dot lg" style={{ background: c.avatarColor }} />
                      <div>
                        <div className="story-contact-name">
                          {resolveLocalizedText(c.displayName, locale)}
                        </div>
                        <div className="story-contact-sub">
                          {resolveLocalizedText(c.subtitle, locale)} · {c.maskedNumber}
                        </div>
                      </div>
                    </div>
                    {c.canCallback && (
                      <button
                        type="button"
                        className="story-mini-call-btn"
                        onClick={() => callbackContact(c.id)}
                      >
                        {locale === 'hi' ? 'कॉल' : 'Call'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {tab === 'recents' && (
              <div className="story-phone-body">
                {callLogs.length === 0 ? (
                  <div className="story-phone-empty">
                    {locale === 'hi' ? 'अभी कोई कॉल रिकॉर्ड नहीं।' : 'No recent calls logged.'}
                  </div>
                ) : (
                  callLogs.map((entry) => {
                    const contact = chapter.contacts.find((c) => c.id === entry.contactId);
                    return (
                      <div key={entry.id} className="story-contact-row">
                        <div>
                          <div className="story-contact-name">
                            {contact
                              ? resolveLocalizedText(contact.displayName, locale)
                              : entry.contactId}
                          </div>
                          <div className="story-contact-sub">
                            {entry.direction} · {entry.status} · {entry.timestampLabel}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="story-mini-call-btn"
                          onClick={() => callbackContact(entry.contactId)}
                        >
                          {locale === 'hi' ? 'कॉल बैक' : 'Call back'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
