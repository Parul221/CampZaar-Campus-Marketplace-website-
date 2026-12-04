import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, Eye, Star, Shield, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { api } from '../../services/api';
import './ListingCard.css';

export default function ListingCard({ listing, variant = 'grid', onDelete }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [liked, setLiked] = useState(Boolean(listing.liked));
  const [liking, setLiking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [removed, setRemoved] = useState(false);
  const seller = listing.seller || {};
  const image = listing.images?.[0] || listing.image || 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&q=80';
  const price = Number(listing.price || 0);
  const isOwner = user?.id && listing.seller_id === user.id;

  useEffect(() => {
    setLiked(Boolean(listing.liked));
  }, [listing.id, listing.liked]);

  if (removed) return null;

  const discount = listing.original_price
    ? Math.round((1 - price / listing.original_price) * 100)
    : null;

  return (
    <div
      className={`listing-card ${variant}`}
      role="link"
      tabIndex={0}
      onClick={() => navigate(`/product/${listing.id}`)}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          navigate(`/product/${listing.id}`);
        }
      }}
    >
      {/* Image */}
      <div className="card-image-wrap">
        <img src={image} alt={listing.title} className="card-image" loading="lazy" />
        <div className="card-image-overlay" />

        {/* Type Badge */}
        <div className={`card-type-badge ${listing.type}`}>
          {listing.type === 'rent' ? '📅 Rent' : '🏷️ Sell'}
        </div>

        {/* Discount Badge */}
        {discount && (
          <div className="card-discount">{discount}% off</div>
        )}

        {/* Like Button */}
        <button
          className={`card-like ${liked ? 'liked' : ''}`}
          type="button"
          aria-label={liked ? 'Remove from saved listings' : 'Save listing'}
          aria-pressed={liked}
          disabled={liking}
          onKeyDown={event => event.stopPropagation()}
          onClick={async event => {
            event.stopPropagation();
            if (!user) {
              navigate('/auth');
              return;
            }
            setLiking(true);
            try {
              const result = await api.likeListing(listing.id);
              setLiked(result.liked);
            } catch (error) {
              console.error('Unable to save listing:', error);
            } finally {
              setLiking(false);
            }
          }}
        >
          <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
        </button>

        {isOwner && (
          <button
            className="card-delete"
            type="button"
            aria-label={`Delete ${listing.title}`}
            title="Delete listing"
            disabled={deleting}
            onKeyDown={event => event.stopPropagation()}
            onClick={async event => {
              event.stopPropagation();
              if (!window.confirm(`Delete "${listing.title}"? This cannot be undone.`)) return;
              setDeleting(true);
              setDeleteError('');
              try {
                await api.deleteListing(listing.id);
                setRemoved(true);
                onDelete?.(listing.id);
              } catch (error) {
                setDeleteError(error.message || 'Unable to delete this listing.');
              } finally {
                setDeleting(false);
              }
            }}
          >
            <Trash2 size={15} />
          </button>
        )}

        {/* Views */}
        <div className="card-views">
          <Eye size={12} />
          <span>{listing.views > 1000 ? `${(listing.views/1000).toFixed(1)}k` : listing.views}</span>
        </div>
      </div>

      {/* Content */}
      <div className="card-content">
        {deleteError && <p className="card-delete-error" role="alert">{deleteError}</p>}
        {/* Condition */}
        <div className="card-condition">{listing.condition}</div>

        <h3 className="card-title">{listing.title}</h3>

        {/* Price Row */}
        <div className="card-price-row">
          <div className="card-price">
            ₹{price.toLocaleString('en-IN')}
            {listing.type === 'rent' && <span>/day</span>}
          </div>
          {listing.original_price && (
            <div className="card-original">₹{Number(listing.original_price).toLocaleString('en-IN')}</div>
          )}
        </div>

        {/* Tags */}
        <div className="card-tags">
          {(listing.tags || []).slice(0, 2).map(tag => (
            <span key={tag} className="card-tag">{tag}</span>
          ))}
        </div>

        {/* Seller */}
        <div className="card-seller">
          <div className="seller-avatar">{seller.full_name?.split(' ').map(word => word[0]).join('').slice(0, 2).toUpperCase() || '?'}</div>
          <div className="seller-info">
            <span className="seller-name">
              {seller.full_name || 'Campus seller'}
              {seller.verified && <Shield size={11} className="verified-icon" />}
            </span>
            <span className="seller-college">{seller.college || 'College student'}</span>
          </div>
          {seller.rating > 0 && <div className="seller-rating">
            <Star size={11} fill="currentColor" />
            <span>{seller.rating}</span>
          </div>}
        </div>
      </div>
    </div>
  );
}
