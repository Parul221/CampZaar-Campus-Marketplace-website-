import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Calendar, Check, Edit3, Grid, LogOut, MapPin, MessageCircle, Save,
  Share2, Shield, Star, Upload, X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import ListingCard from '../components/shared/ListingCard';
import './ProfilePage.css';

const formatInitials = name => name?.split(' ').filter(Boolean).map(word => word[0]).join('').slice(0, 2).toUpperCase() || '?';
const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024;

function prepareProfilePhoto(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('Your browser could not process this photo.'));
        return;
      }
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.84));
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('This image could not be opened. Try another photo.'));
    };
    image.src = objectUrl;
  });
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { user: me, logout, refreshUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [listings, setListings] = useState([]);
  const [activeTab, setActiveTab] = useState('listings');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const targetId = id || me?.id;
  const isMe = targetId === me?.id;

  const cancelEdit = () => {
    setEditForm({
      full_name: profile?.full_name || '',
      college: profile?.college || '',
      bio: profile?.bio || '',
      avatar_url: profile?.avatar_url || '',
    });
    setEditing(false);
    setError('');
  };

  const handlePhotoUpload = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_PROFILE_PHOTO_BYTES) {
      setError('Choose an image smaller than 5 MB.');
      return;
    }

    setUploadingPhoto(true);
    setError('');
    setNotice('');
    try {
      const avatarUrl = await prepareProfilePhoto(file);
      setEditForm(form => ({ ...form, avatar_url: avatarUrl }));
      setNotice('Photo ready. Save changes to update your profile.');
    } catch (uploadError) {
      setError(uploadError.message || 'Unable to process this photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  useEffect(() => {
    if (!me && !id) {
      navigate('/auth');
      return undefined;
    }
    if (!targetId) return undefined;

    let active = true;
    setLoading(true);
    setError('');
    Promise.all([api.getUser(targetId), api.getUserListings(targetId)])
      .then(([nextProfile, nextListings]) => {
        if (!active) return;
        setProfile(nextProfile);
        setListings(nextListings);
        setEditForm({
          full_name: nextProfile.full_name || '',
          college: nextProfile.college || '',
          bio: nextProfile.bio || '',
          avatar_url: nextProfile.avatar_url || '',
        });
      })
      .catch(loadError => {
        if (active) setError(loadError.message || 'Unable to load this profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [targetId, me, navigate, id, reloadKey]);

  const saveProfile = async event => {
    event.preventDefault();
    if (!editForm.full_name.trim() || !editForm.college.trim()) {
      setError('Your name and college are required.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api.updateProfile({
        full_name: editForm.full_name.trim(),
        college: editForm.college.trim(),
        bio: editForm.bio.trim(),
        avatar_url: editForm.avatar_url.trim(),
      });
      const updatedProfile = await api.getUser(targetId);
      await refreshUser();
      setProfile(updatedProfile);
      setEditForm({
        full_name: updatedProfile.full_name || '',
        college: updatedProfile.college || '',
        bio: updatedProfile.bio || '',
        avatar_url: updatedProfile.avatar_url || '',
      });
      setEditing(false);
      setNotice('Your profile has been updated.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleMessage = async () => {
    if (!me) {
      navigate('/auth');
      return;
    }
    setChatLoading(true);
    setError('');
    setNotice('');
    try {
      const conversation = await api.startConversation({ seller_id: targetId });
      navigate(`/chat?conversation=${encodeURIComponent(conversation.id)}`);
    } catch (chatError) {
      setError(chatError.message || 'Unable to start a conversation.');
      setChatLoading(false);
    }
  };

  const shareProfile = async () => {
    setError('');
    setNotice('');
    try {
      if (navigator.share) {
        await navigator.share({ title: `${profile.full_name} on CampZaar`, url: window.location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
        setNotice('Profile link copied to clipboard.');
      } else {
        setError('Sharing is not available in this browser.');
      }
    } catch (shareError) {
      if (shareError.name !== 'AbortError') setError('Unable to share this profile.');
    }
  };

  const submitReview = async event => {
    event.preventDefault();
    if (!reviewRating || !reviewText.trim()) {
      setError('Choose a star rating and add a short review.');
      return;
    }
    setReviewSaving(true);
    setError('');
    setNotice('');
    try {
      await api.reviewUser(targetId, { rating: reviewRating, text: reviewText.trim() });
      const updatedProfile = await api.getUser(targetId);
      setProfile(updatedProfile);
      setReviewRating(0);
      setReviewText('');
      setNotice('Thanks! Your review has been added.');
    } catch (reviewError) {
      setError(reviewError.message || 'Unable to submit your review.');
    } finally {
      setReviewSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  if (loading) {
    return (
      <div className="profile-page">
        <div className="profile-banner"><div className="banner-grad" /><div className="banner-grid" /></div>
        <div className="container">
          <div className="profile-card profile-loading">
            <div className="skeleton profile-skeleton-avatar" />
            <div className="profile-skeleton-copy">
              <div className="skeleton" style={{ height: 28, width: '42%' }} />
              <div className="skeleton" style={{ height: 16, width: '60%' }} />
              <div className="skeleton" style={{ height: 14, width: '76%' }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="profile-page profile-failure">
        <div className="profile-message-card" role="alert">
          <h1>We couldn't load this profile</h1>
          <p>{error || 'The profile may no longer be available.'}</p>
          <button className="btn-primary" onClick={() => setReloadKey(key => key + 1)}>Try again</button>
        </div>
      </div>
    );
  }

  const memberSince = profile.joined_at
    ? new Date(profile.joined_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
    : null;
  const reviews = profile.reviews || [];
  const stats = [
    { label: 'Active listings', value: profile.stats?.listings || 0 },
    { label: 'Items sold', value: profile.stats?.sold || 0 },
    { label: 'Reviews', value: profile.stats?.reviews || 0 },
  ];

  return (
    <div className="profile-page">
      <div className="profile-banner">
        <div className="banner-grad" />
        <div className="banner-grid" />
        <div className="banner-orb banner-orb-one" />
        <div className="banner-orb banner-orb-two" />
      </div>

      <div className="container profile-container">
        <section className="profile-card" aria-label={`${profile.full_name}'s profile`}>
          <div className="profile-avatar-wrap">
            <div className="profile-avatar">{formatInitials(profile.full_name)}</div>
            {profile.avatar_url && (
              <img
                className="profile-avatar-image"
                src={profile.avatar_url}
                alt={`${profile.full_name}'s profile`}
                onError={event => { event.currentTarget.style.display = 'none'; }}
              />
            )}
            {profile.verified && (
              <span className="profile-verified-badge" title="Verified campus member">
                <Shield size={13} />
              </span>
            )}
          </div>

          <div className="profile-main-info">
            {editing ? (
              <form className="edit-form" onSubmit={saveProfile}>
                <div className="edit-form-heading">
                  <div>
                    <span className="profile-eyebrow">YOUR ACCOUNT</span>
                    <h2>Edit profile</h2>
                  </div>
                  <button className="icon-button edit-close" type="button" onClick={cancelEdit} aria-label="Close edit form" disabled={saving || uploadingPhoto}>
                    <X size={18} />
                  </button>
                </div>
                <label className="profile-field">
                  <span>Full name</span>
                  <input
                    className="edit-input"
                    value={editForm.full_name}
                    onChange={event => setEditForm(form => ({ ...form, full_name: event.target.value }))}
                    placeholder="Your full name"
                    maxLength={80}
                    required
                  />
                </label>
                <label className="profile-field">
                  <span>College or university</span>
                  <input
                    className="edit-input"
                    value={editForm.college}
                    onChange={event => setEditForm(form => ({ ...form, college: event.target.value }))}
                    placeholder="Your college"
                    maxLength={120}
                    required
                  />
                </label>
                <div className="profile-photo-settings">
                  <span className="profile-photo-label">Profile photo</span>
                  <div className="profile-photo-controls">
                    <div className="edit-photo-preview">
                      <span>{formatInitials(editForm.full_name)}</span>
                      {editForm.avatar_url && (
                        <img
                          src={editForm.avatar_url}
                          alt="Selected profile photo preview"
                          onError={event => { event.currentTarget.style.display = 'none'; }}
                        />
                      )}
                    </div>
                    <div className="profile-photo-actions">
                      <label className={`photo-upload-btn ${uploadingPhoto ? 'is-disabled' : ''}`} htmlFor="profile-photo-file">
                        <Upload size={15} />
                        {uploadingPhoto ? 'Preparing photo...' : 'Choose a photo'}
                      </label>
                      <input
                        id="profile-photo-file"
                        className="profile-photo-file-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoUpload}
                        disabled={uploadingPhoto}
                      />
                      {editForm.avatar_url && (
                        <button
                          className="photo-remove-btn"
                          type="button"
                          onClick={() => setEditForm(form => ({ ...form, avatar_url: '' }))}
                          disabled={uploadingPhoto}
                        >
                          Remove photo
                        </button>
                      )}
                      <small>JPG, PNG or WebP · up to 5 MB · resized for your profile</small>
                    </div>
                  </div>
                </div>
                <label className="profile-field">
                  <span>Or use a photo URL</span>
                  <input
                    className="edit-input"
                    type="url"
                    value={editForm.avatar_url.startsWith('data:image/') ? '' : editForm.avatar_url}
                    onChange={event => setEditForm(form => ({ ...form, avatar_url: event.target.value }))}
                    placeholder="https://example.com/photo.jpg"
                  />
                </label>
                <label className="profile-field">
                  <span>About you <small>{editForm.bio?.length || 0}/280</small></span>
                  <textarea
                    className="edit-textarea"
                    value={editForm.bio}
                    onChange={event => setEditForm(form => ({ ...form, bio: event.target.value }))}
                    placeholder="Tell your campus community a little about yourself..."
                    rows={3}
                    maxLength={280}
                  />
                </label>
                <div className="edit-actions">
                  <button className="btn-primary save-btn" type="submit" disabled={saving || uploadingPhoto}>
                    {saving || uploadingPhoto ? <span className="btn-spinner" /> : <><Save size={15} /> Save changes</>}
                  </button>
                  <button className="btn-ghost" type="button" onClick={cancelEdit} disabled={saving || uploadingPhoto}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="profile-name-row">
                  <div className="profile-name-block">
                    <span className="profile-eyebrow">CAMPUS COMMUNITY</span>
                    <h1 className="profile-name">{profile.full_name}</h1>
                    <div className="profile-username">@{profile.username}</div>
                  </div>
                  <div className="profile-header-actions">
                    {isMe ? (
                      <>
                        <button className="edit-btn" onClick={() => { setEditing(true); setError(''); setNotice(''); }}>
                          <Edit3 size={15} /><span>Edit profile</span>
                        </button>
                        <button className="icon-button logout-btn" onClick={handleLogout} aria-label="Log out" title="Log out">
                          <LogOut size={17} />
                        </button>
                      </>
                    ) : (
                      <button className="btn-primary profile-message-btn" onClick={handleMessage} disabled={chatLoading}>
                        <MessageCircle size={16} /><span>{chatLoading ? 'Opening chat...' : 'Message'}</span>
                      </button>
                    )}
                    <button className="icon-button profile-share-btn" onClick={shareProfile} aria-label="Share profile" title="Share profile">
                      <Share2 size={17} />
                    </button>
                  </div>
                </div>
                {profile.bio && <p className="profile-bio">{profile.bio}</p>}
                <div className="profile-meta">
                  {profile.college && <div className="profile-meta-item"><MapPin size={14} /><span>{profile.college}</span></div>}
                  {memberSince && <div className="profile-meta-item"><Calendar size={14} /><span>Member since {memberSince}</span></div>}
                  {profile.verified && <div className="profile-meta-item verified-meta"><Shield size={14} /><span>Verified member</span></div>}
                </div>
                {profile.rating > 0 && (
                  <div className="profile-rating">
                    <Star size={15} fill="currentColor" />
                    <strong>{Number(profile.rating).toFixed(1)}</strong>
                    <span>{profile.rating_count || 0} campus reviews</span>
                  </div>
                )}
              </>
            )}
          </div>

          {!editing && (
            <div className="profile-stats">
              {stats.map(stat => (
                <div key={stat.label} className="profile-stat">
                  <div className="pstat-val">{stat.value}</div>
                  <div className="pstat-label">{stat.label}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {(error || notice) && (
          <div className={`profile-notice ${error ? 'is-error' : 'is-success'}`} role={error ? 'alert' : 'status'}>
            <span>{error || notice}</span>
            <button type="button" onClick={() => { setError(''); setNotice(''); }} aria-label="Dismiss message"><X size={16} /></button>
          </div>
        )}

        <div className="profile-tabs" role="tablist" aria-label="Profile sections">
          <button
            id="profile-listings-tab"
            className={`profile-tab ${activeTab === 'listings' ? 'active' : ''}`}
            onClick={() => setActiveTab('listings')}
            role="tab"
            aria-selected={activeTab === 'listings'}
            aria-controls="profile-listings-panel"
          >
            <Grid size={16} /><span>Listings</span><span className="profile-tab-count">{listings.length}</span>
          </button>
          <button
            id="profile-reviews-tab"
            className={`profile-tab ${activeTab === 'reviews' ? 'active' : ''}`}
            onClick={() => setActiveTab('reviews')}
            role="tab"
            aria-selected={activeTab === 'reviews'}
            aria-controls="profile-reviews-panel"
          >
            <Star size={16} /><span>Reviews</span><span className="profile-tab-count">{profile.stats?.reviews || 0}</span>
          </button>
        </div>

        <div className="profile-tab-content">
          {activeTab === 'listings' && (
            <section id="profile-listings-panel" role="tabpanel" aria-labelledby="profile-listings-tab">
              <div className="profile-section-heading">
                <div>
                  <span className="profile-eyebrow">CAMPUS MARKETPLACE</span>
                  <h2>{isMe ? 'Your listings' : `${profile.full_name.split(' ')[0]}'s listings`}</h2>
                </div>
                {isMe && listings.length > 0 && (
                  <button className="edit-btn" onClick={() => navigate('/add-listing')}>Create listing <span aria-hidden="true">+</span></button>
                )}
              </div>
              {listings.length > 0 ? (
                <div className="listings-grid">
                  {listings.map(listing => (
                    <ListingCard
                      key={listing.id}
                      listing={listing}
                      onDelete={deletedId => setListings(current => current.filter(item => item.id !== deletedId))}
                    />
                  ))}
                </div>
              ) : (
                <div className="profile-empty-state">
                  <div className="empty-icon"><Grid size={23} /></div>
                  <h3>{isMe ? 'Your marketplace starts here' : 'Nothing listed just yet'}</h3>
                  <p>{isMe ? 'List something you no longer need and find it a new home on campus.' : 'Check back later to see what they have to offer.'}</p>
                  {isMe && <button className="btn-primary" onClick={() => navigate('/add-listing')}>Create your first listing</button>}
                </div>
              )}
            </section>
          )}

          {activeTab === 'reviews' && (
            <section id="profile-reviews-panel" role="tabpanel" aria-labelledby="profile-reviews-tab" className="reviews-section">
              <div className="profile-section-heading">
                <div>
                  <span className="profile-eyebrow">COMMUNITY FEEDBACK</span>
                  <h2>Reviews</h2>
                </div>
                {profile.rating > 0 && (
                  <div className="reviews-overview">
                    <Star size={18} fill="currentColor" />
                    <strong>{Number(profile.rating).toFixed(1)}</strong>
                    <span>from {profile.rating_count || 0} reviews</span>
                  </div>
                )}
              </div>

              {me && !isMe && (
                <form className="review-form" onSubmit={submitReview}>
                  <div className="review-form-copy">
                    <h3>Done a deal together?</h3>
                    <p>Share a quick review to help other students trade with confidence.</p>
                  </div>
                  <div className="review-rating-picker" role="radiogroup" aria-label="Your rating">
                    {[1, 2, 3, 4, 5].map(rating => (
                      <button
                        key={rating}
                        className="review-star-button"
                        type="button"
                        role="radio"
                        aria-checked={reviewRating === rating}
                        aria-label={`${rating} ${rating === 1 ? 'star' : 'stars'}`}
                        onClick={() => setReviewRating(rating)}
                      >
                        <Star size={22} fill={rating <= reviewRating ? 'currentColor' : 'none'} />
                      </button>
                    ))}
                  </div>
                  <label className="profile-field">
                    <span>Your review</span>
                    <textarea
                      className="edit-textarea"
                      value={reviewText}
                      onChange={event => setReviewText(event.target.value)}
                      placeholder="How was your experience?"
                      rows={3}
                      maxLength={1000}
                      required
                    />
                  </label>
                  <div className="review-form-footer">
                    <span>{reviewText.length}/1000</span>
                    <button className="btn-primary" type="submit" disabled={reviewSaving || !reviewRating || !reviewText.trim()}>
                      {reviewSaving ? <span className="btn-spinner" /> : <><Check size={16} /> Post review</>}
                    </button>
                  </div>
                </form>
              )}

              {reviews.length > 0 ? (
                <div className="reviews-list">
                  {reviews.map(review => (
                    <article key={review.id} className="review-card">
                      <div className="review-header">
                        <div className="review-avatar">
                          <span>{formatInitials(review.full_name)}</span>
                          {review.avatar_url && (
                            <img src={review.avatar_url} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} />
                          )}
                        </div>
                        <div className="review-meta">
                          <div className="review-name">{review.full_name || 'Campus member'}</div>
                          <div className="review-stars" aria-label={`${review.rating} out of 5 stars`}>
                            {[1, 2, 3, 4, 5].map(star => (
                              <Star key={star} size={13} fill={star <= review.rating ? 'currentColor' : 'none'} />
                            ))}
                          </div>
                        </div>
                        <time className="review-date" dateTime={review.created_at}>
                          {new Date(review.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </time>
                      </div>
                      <p className="review-text">{review.text}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="profile-empty-state review-empty-state">
                  <div className="empty-icon"><Star size={23} /></div>
                  <h3>No reviews yet</h3>
                  <p>Reviews from campus members will show up here.</p>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
