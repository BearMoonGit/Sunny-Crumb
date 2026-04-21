import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useI18n } from './i18n/I18nProvider'
import { LanguageSwitcher } from './i18n/LanguageSwitcher'
import { AVATAR_BUCKET, supabase } from './supabase'

type ReadingSession = {
  id: string
  created_by: string
  book_title: string
  book_author: string
  total_chapters: number
  description: string | null
  created_at: string
}

type SessionMember = {
  session_id: string
  member_id: string
}

type ProgressEntry = {
  id: string
  session_id: string
  member_id: string
  chapter_number: number
  created_at: string
}

type Comment = {
  id: string
  session_id: string
  member_id: string
  body: string
  created_at: string
  updated_at?: string
}

type Reaction = {
  id: string
  comment_id: string
  member_id: string
  emoji: string
}

const reactionOptions = ['👍', '❤️', '👏', '🔥', '🤔', '🎉']
const avatarMimeToExt: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
const maxAvatarBytes = 2 * 1024 * 1024
type AppView = 'all' | 'mine' | 'profile'

function App() {
  const { t } = useI18n()
  const [authSession, setAuthSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)

  const [view, setView] = useState<AppView>('all')
  const [displayName, setDisplayName] = useState(() => t('profile.defaultReaderName'))
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [profileSaved, setProfileSaved] = useState('')
  const avatarFileInputRef = useRef<HTMLInputElement>(null)

  const [sessions, setSessions] = useState<ReadingSession[]>([])
  const [memberships, setMemberships] = useState<SessionMember[]>([])
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)

  const [bookTitle, setBookTitle] = useState('')
  const [bookAuthor, setBookAuthor] = useState('')
  const [totalChapters, setTotalChapters] = useState(12)
  const [description, setDescription] = useState('')

  const [progressEntries, setProgressEntries] = useState<ProgressEntry[]>([])
  const [progressChapter, setProgressChapter] = useState(1)
  const [comments, setComments] = useState<Comment[]>([])
  const [newComment, setNewComment] = useState('')
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null)
  const [editingCommentText, setEditingCommentText] = useState('')
  const [reactions, setReactions] = useState<Reaction[]>([])

  const userId = authSession?.user.id ?? null
  const selectedSession = useMemo(
    () => sessions.find((sessionItem) => sessionItem.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId],
  )

  const isJoined = useMemo(
    () => Boolean(userId && selectedSessionId && memberships.some((m) => m.member_id === userId && m.session_id === selectedSessionId)),
    [memberships, selectedSessionId, userId],
  )
  const mySessionIds = useMemo(
    () => new Set(memberships.filter((m) => m.member_id === userId).map((m) => m.session_id)),
    [memberships, userId],
  )
  const visibleSessions = useMemo(
    () => (view === 'mine' ? sessions.filter((sessionItem) => mySessionIds.has(sessionItem.id)) : sessions),
    [mySessionIds, sessions, view],
  )

  const latestProgressByMember = useMemo(() => {
    const map = new Map<string, ProgressEntry>()
    const sorted = [...progressEntries].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )
    for (const entry of sorted) {
      if (!map.has(entry.member_id)) {
        map.set(entry.member_id, entry)
      }
    }
    return map
  }, [progressEntries])

  const groupedReactions = useMemo(() => {
    const result = new Map<string, Map<string, number>>()
    reactions.forEach((reaction) => {
      if (!result.has(reaction.comment_id)) {
        result.set(reaction.comment_id, new Map())
      }
      const perComment = result.get(reaction.comment_id)!
      perComment.set(reaction.emoji, (perComment.get(reaction.emoji) ?? 0) + 1)
    })
    return result
  }, [reactions])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setAuthSession(data.session)
      setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, updatedSession) => {
      setAuthSession(updatedSession)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!userId) return
    void loadProfile(userId)
    void loadSessions()
  }, [userId])

  useEffect(() => {
    if (!selectedSessionId || !userId) return
    void loadSessionDetails(selectedSessionId)
  }, [selectedSessionId, userId])

  async function loadSessions() {
    setError(null)
    const { data: sessionRows, error: sessionsError } = await supabase
      .from('reading_sessions')
      .select('id,created_by,book_title,book_author,total_chapters,description,created_at')
      .order('created_at', { ascending: false })

    if (sessionsError) {
      setError(sessionsError.message)
      return
    }

    const { data: membershipRows, error: membershipError } = await supabase
      .from('session_members')
      .select('session_id,member_id')

    if (membershipError) {
      setError(membershipError.message)
      return
    }

    setSessions((sessionRows as ReadingSession[]) ?? [])
    setMemberships((membershipRows as SessionMember[]) ?? [])
    setSelectedSessionId((prev) => prev ?? sessionRows?.[0]?.id ?? null)
  }

  async function loadProfile(id: string) {
    const { data, error: profileError } = await supabase
      .from('profiles')
      .select('display_name,avatar_url')
      .eq('id', id)
      .maybeSingle()

    if (profileError) {
      setError(profileError.message)
      return
    }
    setDisplayName(data?.display_name || t('profile.defaultReaderName'))
    setAvatarUrl(data?.avatar_url || '')
  }

  async function uploadProfileAvatar(file: File | null) {
    if (!file || !userId) return
    setError(null)
    setProfileSaved('')
    const ext = avatarMimeToExt[file.type]
    if (!ext) {
      setError(t('errors.avatarMime'))
      return
    }
    if (file.size > maxAvatarBytes) {
      setError(t('errors.avatarSize'))
      return
    }
    setAvatarUploading(true)
    const path = `${userId}/avatar.${ext}`
    const { error: uploadError } = await supabase.storage.from(AVATAR_BUCKET).upload(path, file, {
      upsert: true,
      contentType: file.type,
    })
    if (uploadError) {
      setError(uploadError.message)
      setAvatarUploading(false)
      if (avatarFileInputRef.current) avatarFileInputRef.current.value = ''
      return
    }
    const {
      data: { publicUrl },
    } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path)
    setAvatarUrl(publicUrl)
    const name = displayName.trim() || t('profile.defaultReaderName')
    const { error: saveError } = await supabase.from('profiles').upsert({
      id: userId,
      display_name: name,
      avatar_url: publicUrl,
    })
    setAvatarUploading(false)
    if (avatarFileInputRef.current) avatarFileInputRef.current.value = ''
    if (saveError) {
      setError(saveError.message)
      return
    }
    setProfileSaved(t('toasts.avatarUploaded'))
  }

  async function clearProfileAvatar() {
    if (!userId) return
    setError(null)
    setProfileSaved('')
    const name = displayName.trim() || t('profile.defaultReaderName')
    const { error: saveError } = await supabase.from('profiles').upsert({
      id: userId,
      display_name: name,
      avatar_url: null,
    })
    if (saveError) {
      setError(saveError.message)
      return
    }
    setAvatarUrl('')
    setProfileSaved(t('toasts.avatarRemoved'))
  }

  async function loadSessionDetails(sessionId: string) {
    setError(null)
    const [progressRes, commentsRes] = await Promise.all([
      supabase
        .from('session_progress')
        .select('id,session_id,member_id,chapter_number,created_at')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: false }),
      supabase
        .from('session_comments')
        .select('id,session_id,member_id,body,created_at')
        .eq('session_id', sessionId)
        .eq('is_deleted', false)
        .order('created_at', { ascending: true }),
    ])

    if (progressRes.error) {
      setError(progressRes.error.message)
      return
    }
    if (commentsRes.error) {
      setError(commentsRes.error.message)
      return
    }

    setProgressEntries((progressRes.data as ProgressEntry[]) ?? [])
    const commentRows = (commentsRes.data as Comment[]) ?? []
    setComments(commentRows)

    if (commentRows.length > 0) {
      const commentIds = commentRows.map((comment) => comment.id)
      const { data: reactionRows, error: reactionsError } = await supabase
        .from('comment_reactions')
        .select('id,comment_id,member_id,emoji')
        .in('comment_id', commentIds)

      if (reactionsError) {
        setError(reactionsError.message)
        return
      }
      setReactions((reactionRows as Reaction[]) ?? [])
    } else {
      setReactions([])
    }
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (isSignUp) {
      const { error: authError } = await supabase.auth.signUp({ email, password })
      if (authError) setError(authError.message)
      return
    }
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password })
    if (authError) setError(authError.message)
  }

  async function sendPasswordReset() {
    if (!email.trim()) {
      setError(t('errors.enterEmailForReset'))
      return
    }
    setError(null)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim())
    if (resetError) {
      setError(resetError.message)
      return
    }
    setProfileSaved(t('toasts.passwordResetSent'))
  }

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userId) return
    setError(null)

    setBusy(true)
    const { data: createdSession, error: createError } = await supabase
      .from('reading_sessions')
      .insert({
        created_by: userId,
        book_title: bookTitle.trim(),
        book_author: bookAuthor.trim(),
        total_chapters: totalChapters,
        description: description.trim() || null,
      })
      .select('id')
      .single()

    if (createError || !createdSession) {
      setError(createError?.message ?? t('errors.createSessionFailed'))
      setBusy(false)
      return
    }

    await supabase.from('session_members').insert({ session_id: createdSession.id, member_id: userId })
    setBookTitle('')
    setBookAuthor('')
    setDescription('')
    setTotalChapters(12)
    await loadSessions()
    setSelectedSessionId(createdSession.id)
    await loadSessionDetails(createdSession.id)
    setBusy(false)
  }

  async function joinSession(sessionId: string) {
    if (!userId) return
    setError(null)
    const { error: joinError } = await supabase
      .from('session_members')
      .insert({ session_id: sessionId, member_id: userId })

    if (joinError && !joinError.message.includes('duplicate key')) {
      setError(joinError.message)
      return
    }
    await loadSessions()
    await loadSessionDetails(sessionId)
  }

  async function leaveSession(sessionId: string) {
    if (!userId) return
    setError(null)
    const { error: leaveError } = await supabase
      .from('session_members')
      .delete()
      .eq('session_id', sessionId)
      .eq('member_id', userId)

    if (leaveError) {
      setError(leaveError.message)
      return
    }
    await loadSessions()
    if (selectedSessionId) {
      await loadSessionDetails(selectedSessionId)
    }
  }

  async function submitProgress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedSessionId || !userId || !selectedSession) return
    if (progressChapter < 0 || progressChapter > selectedSession.total_chapters) {
      setError(t('errors.chapterOutOfRange', { max: selectedSession.total_chapters }))
      return
    }
    setError(null)
    const { error: progressError } = await supabase.from('session_progress').insert({
      session_id: selectedSessionId,
      member_id: userId,
      chapter_number: progressChapter,
    })
    if (progressError) {
      setError(progressError.message)
      return
    }
    await loadSessionDetails(selectedSessionId)
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedSessionId || !userId || !newComment.trim()) return
    setError(null)
    const { error: commentError } = await supabase.from('session_comments').insert({
      session_id: selectedSessionId,
      member_id: userId,
      body: newComment.trim(),
    })
    if (commentError) {
      setError(commentError.message)
      return
    }
    setNewComment('')
    await loadSessionDetails(selectedSessionId)
  }

  async function startEditingComment(comment: Comment) {
    setEditingCommentId(comment.id)
    setEditingCommentText(comment.body)
  }

  async function saveEditedComment(commentId: string) {
    if (!editingCommentText.trim()) return
    setError(null)
    const { error: updateError } = await supabase
      .from('session_comments')
      .update({ body: editingCommentText.trim(), updated_at: new Date().toISOString() })
      .eq('id', commentId)
      .eq('member_id', userId)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setEditingCommentId(null)
    setEditingCommentText('')
    if (selectedSessionId) await loadSessionDetails(selectedSessionId)
  }

  async function deleteComment(commentId: string) {
    setError(null)
    const { error: deleteError } = await supabase
      .from('session_comments')
      .update({ is_deleted: true, body: '[deleted]', updated_at: new Date().toISOString() })
      .eq('id', commentId)
      .eq('member_id', userId)
    if (deleteError) {
      setError(deleteError.message)
      return
    }
    if (selectedSessionId) await loadSessionDetails(selectedSessionId)
  }

  async function addReaction(commentId: string, emoji: string) {
    if (!userId) return
    setError(null)
    const { error: reactionError } = await supabase.from('comment_reactions').insert({
      comment_id: commentId,
      member_id: userId,
      emoji,
    })
    if (reactionError && !reactionError.message.includes('duplicate key')) {
      setError(reactionError.message)
      return
    }
    if (selectedSessionId) await loadSessionDetails(selectedSessionId)
  }

  async function removeReaction(commentId: string, emoji: string) {
    if (!userId) return
    setError(null)
    const { error: removeError } = await supabase
      .from('comment_reactions')
      .delete()
      .eq('comment_id', commentId)
      .eq('member_id', userId)
      .eq('emoji', emoji)
    if (removeError) {
      setError(removeError.message)
      return
    }
    if (selectedSessionId) await loadSessionDetails(selectedSessionId)
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userId) return
    setError(null)
    setProfileSaved('')
    const name = displayName.trim() || t('profile.defaultReaderName')
    const { error: saveError } = await supabase.from('profiles').upsert({
      id: userId,
      display_name: name,
      avatar_url: avatarUrl.trim() || null,
    })
    if (saveError) {
      setError(saveError.message)
      return
    }
    setProfileSaved(t('toasts.profileSaved'))
  }

  async function signOut() {
    await supabase.auth.signOut()
    setSessions([])
    setMemberships([])
    setSelectedSessionId(null)
  }

  if (loading) return <main className="shell">{t('common.loading')}</main>

  if (!authSession) {
    return (
      <main className="shell auth-shell">
        <section className="card">
          <div className="auth-lang-bar">
            <LanguageSwitcher />
          </div>
          <h1>{t('app.title')}</h1>
          <p className="muted">{t('app.tagline')}</p>
          <form onSubmit={handleAuthSubmit} className="stack">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              placeholder={t('auth.emailPlaceholder')}
              required
            />
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              placeholder={t('auth.passwordPlaceholder')}
              required
            />
            <button type="submit">{isSignUp ? t('auth.signUp') : t('auth.signIn')}</button>
          </form>
          <button className="ghost" onClick={() => setIsSignUp((prev) => !prev)}>
            {isSignUp ? t('auth.toggleToSignIn') : t('auth.toggleToSignUp')}
          </button>
          <button className="ghost" onClick={sendPasswordReset}>{t('auth.resetPassword')}</button>
          {error && <p className="error">{error}</p>}
          {profileSaved && <p className="success">{profileSaved}</p>}
        </section>
      </main>
    )
  }

  return (
    <main className="shell app-shell">
      <header className="topbar">
        <h1>{t('app.title')}</h1>
        <div className="row wrap topbar-actions">
          <LanguageSwitcher />
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="topbar-avatar" width={32} height={32} />
          ) : null}
          <button className={view === 'all' ? '' : 'ghost'} onClick={() => setView('all')}>{t('nav.allSessions')}</button>
          <button className={view === 'mine' ? '' : 'ghost'} onClick={() => setView('mine')}>{t('nav.mySessions')}</button>
          <button className={view === 'profile' ? '' : 'ghost'} onClick={() => setView('profile')}>{t('nav.profile')}</button>
          <button onClick={signOut} className="ghost">{t('nav.signOut')}</button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {profileSaved && <p className="success">{profileSaved}</p>}

      {view === 'profile' ? (
        <section className="card panel">
          <h2>{t('profile.title')}</h2>
          <form onSubmit={saveProfile} className="stack">
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t('profile.displayNamePlaceholder')}
              required
            />
            <div className="profile-avatar-block">
              <p className="muted">{t('profile.avatarOptional')}</p>
              <div className="profile-avatar-preview">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="profile-avatar-img" />
                ) : (
                  <span className="muted">{t('profile.noAvatarYet')}</span>
                )}
              </div>
              <input
                ref={avatarFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                id="avatar-file-input"
                onChange={(e) => void uploadProfileAvatar(e.target.files?.[0] ?? null)}
              />
              <div className="row wrap">
                <button
                  type="button"
                  className="ghost"
                  disabled={avatarUploading}
                  onClick={() => avatarFileInputRef.current?.click()}
                >
                  {avatarUploading ? t('profile.uploading') : t('profile.uploadImage')}
                </button>
                {avatarUrl ? (
                  <button type="button" className="ghost" disabled={avatarUploading} onClick={() => void clearProfileAvatar()}>
                    {t('profile.removeAvatar')}
                  </button>
                ) : null}
              </div>
              <label className="stack" htmlFor="avatar-url-input">
                <span className="muted">{t('profile.pasteImageUrl')}</span>
                <input
                  id="avatar-url-input"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder={t('profile.imageUrlPlaceholder')}
                />
              </label>
            </div>
            <button type="submit">{t('profile.saveProfile')}</button>
          </form>
        </section>
      ) : (
      <section className="layout">
        <aside className="card panel">
          <h2>{t('createSession.title')}</h2>
          <form onSubmit={createSession} className="stack">
            <input
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              placeholder={t('createSession.bookTitle')}
              required
            />
            <input
              value={bookAuthor}
              onChange={(e) => setBookAuthor(e.target.value)}
              placeholder={t('createSession.author')}
              required
            />
            <input
              value={totalChapters}
              onChange={(e) => setTotalChapters(Number(e.target.value))}
              type="number"
              min={1}
              placeholder={t('createSession.totalChapters')}
              required
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('createSession.descriptionOptional')}
              rows={3}
            />
            <button type="submit" disabled={busy}>{t('createSession.submit')}</button>
          </form>

          <h2>{view === 'mine' ? t('sessions.mineTitle') : t('sessions.publicTitle')}</h2>
          <div className="stack">
            {visibleSessions.map((sessionItem) => {
              const count = memberships.filter((m) => m.session_id === sessionItem.id).length
              const joined = Boolean(userId && memberships.some((m) => m.session_id === sessionItem.id && m.member_id === userId))
              return (
                <button
                  key={sessionItem.id}
                  className={`session-button ${selectedSessionId === sessionItem.id ? 'active' : ''}`}
                  onClick={() => setSelectedSessionId(sessionItem.id)}
                >
                  <strong>{sessionItem.book_title}</strong>
                  <span>{sessionItem.book_author}</span>
                  <span>{t('sessions.memberCount', { count })}</span>
                  {!joined && <span className="pill">{t('sessions.notJoined')}</span>}
                </button>
              )
            })}
            {visibleSessions.length === 0 && <p className="muted">{t('sessions.empty')}</p>}
          </div>
        </aside>

        <section className="card panel">
          {!selectedSession ? (
            <p className="muted">{t('sessionDetail.pickSession')}</p>
          ) : (
            <>
              <h2>{selectedSession.book_title}</h2>
              <p className="muted">{selectedSession.book_author}</p>
              <p>{selectedSession.description ?? t('sessionDetail.noDescription')}</p>

              {!isJoined ? (
                <button onClick={() => joinSession(selectedSession.id)}>{t('sessionDetail.join')}</button>
              ) : (
                <button className="ghost" onClick={() => leaveSession(selectedSession.id)}>{t('sessionDetail.leave')}</button>
              )}

              <h3>{t('sessionDetail.progressHeading')}</h3>
              {isJoined && (
                <form className="inline-form" onSubmit={submitProgress}>
                  <input
                    type="number"
                    min={0}
                    max={selectedSession.total_chapters}
                    value={progressChapter}
                    onChange={(e) => setProgressChapter(Number(e.target.value))}
                    required
                  />
                  <button type="submit">{t('sessionDetail.saveProgress')}</button>
                </form>
              )}
              <div className="stack">
                {Array.from(new Set(memberships.filter((m) => m.session_id === selectedSession.id).map((m) => m.member_id))).map((memberId) => {
                  const current = latestProgressByMember.get(memberId)?.chapter_number ?? 0
                  const percent = Math.round((current / selectedSession.total_chapters) * 100)
                  return (
                    <article key={memberId} className="progress-card">
                      <div className="row">
                        <small>
                          {memberId === userId
                            ? t('sessionDetail.you')
                            : t('sessionDetail.memberLabel', { id: memberId.slice(0, 6) })}
                        </small>
                        <small>
                          {t('sessionDetail.chapterLine', {
                            current,
                            total: selectedSession.total_chapters,
                          })}
                        </small>
                      </div>
                      <div className="bar">
                        <div className="fill" style={{ width: `${percent}%` }} />
                      </div>
                    </article>
                  )
                })}
              </div>

              <h3>{t('sessionDetail.discussionHeading')}</h3>
              {isJoined && (
                <form onSubmit={submitComment} className="stack">
                  <textarea
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    rows={3}
                    placeholder={t('sessionDetail.commentPlaceholder')}
                  />
                  <button type="submit">{t('sessionDetail.postComment')}</button>
                </form>
              )}
              <div className="stack">
                {comments.map((comment) => {
                  const reactionsForComment = groupedReactions.get(comment.id) ?? new Map()
                  const mine = comment.member_id === userId
                  const isEditing = editingCommentId === comment.id
                  return (
                    <article className="comment-card" key={comment.id}>
                      <small>
                        {mine
                          ? t('sessionDetail.you')
                          : t('sessionDetail.memberLabel', { id: comment.member_id.slice(0, 6) })}
                      </small>
                      {isEditing ? (
                        <div className="stack">
                          <textarea
                            rows={3}
                            value={editingCommentText}
                            onChange={(event) => setEditingCommentText(event.target.value)}
                          />
                          <div className="row wrap">
                            <button onClick={() => saveEditedComment(comment.id)}>{t('comment.save')}</button>
                            <button className="ghost" onClick={() => setEditingCommentId(null)}>{t('comment.cancel')}</button>
                          </div>
                        </div>
                      ) : (
                        <p>{comment.body === '[deleted]' ? t('comment.removed') : comment.body}</p>
                      )}
                      <div className="row wrap">
                        {Array.from(reactionsForComment.entries()).map(([emoji, count]) => (
                          <span className="reaction-pill" key={`${comment.id}-${emoji}`}>{emoji} {count}</span>
                        ))}
                      </div>
                      {isJoined && (
                        <div className="row wrap">
                          {reactionOptions.map((emoji) => (
                            <button key={emoji} className="ghost" onClick={() => addReaction(comment.id, emoji)}>
                              + {emoji}
                            </button>
                          ))}
                          {reactionOptions.map((emoji) => (
                            <button key={`${emoji}-remove`} className="ghost" onClick={() => removeReaction(comment.id, emoji)}>
                              - {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                      {mine && !isEditing && (
                        <div className="row wrap">
                          <button className="ghost" onClick={() => startEditingComment(comment)}>{t('comment.edit')}</button>
                          <button className="ghost" onClick={() => deleteComment(comment.id)}>{t('comment.delete')}</button>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            </>
          )}
        </section>
      </section>
      )}
    </main>
  )
}

export default App
