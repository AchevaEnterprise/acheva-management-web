import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';

import { Skeleton } from '../../shared/skeleton';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ViewportService } from '../../core/services/viewport';
import { ChatThread } from './chat-thread';
import { AnnounceDialog, NewChatDialog } from './messages-dialogs';
import {
  IConversationSummary,
  IDirectoryPerson,
  IMessage,
  IStreamEvent,
} from './messaging.model';
import { MessagingService } from './messaging.service';
import {
  appendMessage,
  lastMessageFrom,
  mergeInbox,
  mergeThread,
  messageFrom,
  settleLastMessage,
  settleMessage,
  withLastMessage,
} from './inbox-sync';
import { listTimestamp } from './message-day';
import { readablePreview } from './readable-text';

/**
 * Messages in the management portal (the user, 2026-12-09).
 *
 * The DVC chats with any member of staff and with Exams & Records, and posts
 * announcements to the university, one faculty or one department. Exams &
 * Records chat with the DVC. Staff can start a chat with the DVC from their
 * own Messages page. The same two panes as every Acheva chat: threads on the
 * left, the conversation on the right; on a phone an open chat takes the
 * screen.
 */
@Component({
  selector: 'app-messages',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton, ChatThread],
  templateUrl: './messages.html',
  styleUrl: './messages.scss',
})
export class Messages implements OnInit {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly isDvc = inject(AuthService).isDvc;
  private readonly messaging = inject(MessagingService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = inject(ViewportService);
  readonly isMobile = this.viewport.isMobile;

  readonly threads = signal<IConversationSummary[]>([]);
  readonly messages = signal<IMessage[]>([]);
  readonly active = signal<IConversationSummary | null>(null);
  readonly loadingInbox = signal(true);
  readonly loadingThread = signal(false);
  readonly search = signal('');
  /** Unread only, or everything? */
  readonly unreadOnly = signal(false);

  readonly filtered = computed(() => {
    const term = this.search().trim().toLowerCase();
    const rows = this.unreadOnly()
      ? this.threads().filter((t) => t.unread > 0)
      : this.threads();

    if (!term) return rows;
    return rows.filter(
      (t) =>
        (t.title ?? '').toLowerCase().includes(term) ||
        (t.subtitle ?? '').toLowerCase().includes(term) ||
        (t.lastMessage?.preview ?? '').toLowerCase().includes(term)
    );
  });

  readonly waiting = computed(
    () => this.threads().filter((t) => t.unread > 0).length
  );

  constructor() {
    // Phone: an open chat takes the whole screen, composer at the foot,
    // so the bars step aside — and come back when it closes.
    effect(() => this.viewport.hideChrome.set(this.isMobile() && !!this.active()));
    this.destroyRef.onDestroy(() => this.viewport.hideChrome.set(false));
  }

  /** Phone: back from a chat to the list. */
  closeThread(): void {
    this.active.set(null);
    this.messaging.setActiveConversation(null);
  }

  ngOnInit(): void {
    this.loadInbox();

    this.messaging.start();
    this.messaging.stream$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.onStreamEvent(event));

    // The stream was down, or the tab was away: refetch the queue and the
    // open thread.
    this.messaging.resync$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadInbox();
        const open = this.active();
        if (open) this.loadThread(open.id);
      });

    this.destroyRef.onDestroy(() => this.messaging.setActiveConversation(null));
  }

  /** Only the newest queue request may write the list; see the staff inbox. */
  private inboxRequest = 0;

  private loadInbox(): void {
    const request = ++this.inboxRequest;
    this.messaging
      .inbox()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resp) => {
          if (request !== this.inboxRequest) return;
          this.threads.set(
            mergeInbox(
              this.threads(),
              resp.data.conversations.filter((c) => c.kind !== 'SUPPORT'),
              this.active()?.id ?? null
            )
          );
          this.loadingInbox.set(false);
          // A notice about a message opens its chat (`?c=`).
          const wanted = this.route.snapshot.queryParamMap.get('c');
          if (wanted && this.active()?.id !== wanted) {
            const row = this.threads().find((t) => t.id === wanted);
            if (row) this.open(row);
          }
        },
        error: () => this.loadingInbox.set(false),
      });
  }

  open(thread: IConversationSummary): void {
    this.active.set(thread);
    this.messaging.setActiveConversation(thread.id);
    this.loadingThread.set(true);
    this.messages.set([]);
    this.loadThread(thread.id);
    // The pill goes now; the server is told once, when the thread has loaded.
    this.zeroUnread(thread.id);
  }

  /**
   * Fetch the open thread. A resync lays the fresh page over what is on
   * screen, keeping replies still sending; a reply for a thread no longer
   * open is dropped.
   */
  private loadThread(conversationId: string): void {
    this.messaging
      .thread(conversationId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resp) => {
          if (this.active()?.id !== conversationId) return;
          const fresh = [...resp.data.messages].reverse();
          this.messages.update((rows) => mergeThread(rows, fresh));
          this.loadingThread.set(false);
          if (resp.data.conversation.unread > 0) this.clearUnread(conversationId);
        },
        error: () => {
          if (this.active()?.id === conversationId) this.loadingThread.set(false);
        },
      });
  }

  private zeroUnread(conversationId: string): void {
    this.threads.update((rows) =>
      rows.map((row) =>
        row.id === conversationId && row.unread > 0 ? { ...row, unread: 0 } : row
      )
    );
  }

  private clearUnread(conversationId: string): void {
    this.zeroUnread(conversationId);
    this.messaging
      .markRead(conversationId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  send(body: string): void {
    const thread = this.active();
    if (!body || !thread) return;

    const localId = `pending-${Date.now()}`;
    const at = new Date().toISOString();
    this.messages.update((rows) => [
      ...rows,
      {
        id: localId,
        body,
        kind: 'TEXT',
        sender: null,
        mine: true,
        createdAt: at,
        pending: true,
        read: false,
      },
    ]);
    // The row moves with the bubble, not a round trip later.
    this.threads.update((rows) =>
      withLastMessage(
        rows,
        thread.id,
        { preview: body, at, sender: null, mine: true, read: false, pending: true, localId },
        'keep'
      )
    );

    this.messaging
      .send(thread.id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resp) => {
          this.messages.update((rows) => settleMessage(rows, localId, resp.data));
          this.threads.update((rows) =>
            settleLastMessage(rows, thread.id, localId, resp.data)
          );
        },
        error: () => {
          this.messages.update((rows) =>
            rows.map((row) =>
              row.id === localId ? { ...row, pending: false, failed: true } : row
            )
          );
          this.threads.update((rows) =>
            settleLastMessage(rows, thread.id, localId, null)
          );
          this.toast.error('That message did not send. Check your connection.');
        },
      });
  }

  private onStreamEvent(event: IStreamEvent): void {
    if (event.type === 'conversation:new') {
      this.loadInbox();
      return;
    }

    if (event.type === 'message:read') {
      this.applyReadReceipt(event);
      return;
    }

    if (event.type !== 'message:new') return;

    const { conversationId } = event.payload;

    // A thread this page has not seen is a NEW one — refetch rather than
    // invent a row, so it arrives with the sender's real name attached.
    if (!this.threads().some((t) => t.id === conversationId)) {
      this.loadInbox();
      return;
    }

    // The open thread gets the bubble AND its row moves with it; any other
    // moves up with one more unread.
    const isOpen = this.active()?.id === conversationId;
    this.threads.update((rows) =>
      withLastMessage(rows, conversationId, lastMessageFrom(event), isOpen ? 'clear' : 'add')
    );

    if (isOpen) {
      this.messages.update((rows) => appendMessage(rows, messageFrom(event)));
      this.clearUnread(conversationId);
    }
  }

  private applyReadReceipt(event: IStreamEvent): void {
    const { conversationId } = event.payload;
    const readAt = new Date(event.payload.at ?? Date.now()).getTime();

    if (this.active()?.id === conversationId) {
      this.messages.update((rows) =>
        rows.map((row) =>
          row.mine && !row.read && new Date(row.createdAt).getTime() <= readAt
            ? { ...row, read: true }
            : row
        )
      );
    }
  }

  initials(thread: IConversationSummary): string {
    return (thread.title ?? '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  /** A preview safe to print — never raw ciphertext. See `readable-text.ts`. */
  previewOf(conversation: IConversationSummary): string {
    return readablePreview(conversation.lastMessage?.preview);
  }

  /** Time for today's messages, a day for anything older. */
  stampFor(thread: IConversationSummary): string {
    return listTimestamp(thread.lastMessage?.at);
  }

  /** Start, or reopen, a chat with somebody from the picker. */
  newChat(): void {
    this.dialog
      .open(NewChatDialog, { width: '520px', maxWidth: '94vw', data: { isDvc: this.isDvc() }, autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((person: IDirectoryPerson | null | undefined) => {
        if (!person) return;
        this.messaging
          .openConversation(person.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (resp) => this.openById(String(resp.data._id)),
            error: (error: { error?: { message?: string } }) =>
              this.toast.error(error.error?.message ?? 'That chat could not be opened.'),
          });
      });
  }

  /** The DVC's announcement. */
  announce(): void {
    this.dialog
      .open(AnnounceDialog, { width: '600px', maxWidth: '94vw', autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((sent: { recipients: number; conversationId: string } | null | undefined) => {
        if (!sent) return;
        this.toast.success(`Announcement sent to ${sent.recipients} ${sent.recipients === 1 ? 'person' : 'people'}.`);
        this.openById(sent.conversationId);
      });
  }

  /** Open a thread by id once the list carries it. */
  private openById(conversationId: string): void {
    void this.router.navigate([], { queryParams: { c: conversationId }, replaceUrl: true });
    const row = this.threads().find((t) => t.id === conversationId);
    if (row) {
      this.open(row);
      return;
    }
    this.messaging
      .thread(conversationId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (resp) => {
          const summary = resp.data.conversation;
          this.threads.update((rows) => [summary, ...rows.filter((r) => r.id !== summary.id)]);
          this.open(summary);
        },
        error: () => undefined,
      });
  }

  /** "Announcement · From the DVC · All staff in the university", or who they are. */
  lineFor(conversation: IConversationSummary): string | null {
    if (conversation.kind === 'ANNOUNCEMENT') return `Announcement · ${conversation.audienceLabel ?? ''}`;
    return conversation.subtitle;
  }

  trackById = (_: number, item: { id: string }) => item.id;
}
