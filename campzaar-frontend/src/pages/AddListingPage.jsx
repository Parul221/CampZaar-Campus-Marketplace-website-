import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, CheckCircle, Camera, X } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { categories } from '../data/mockData';
import './AddListingPage.css';

const steps = ['Basic Info', 'Details', 'Pricing', 'Review'];
const conditions = ['Like New', 'Good', 'Fair', 'For Parts'];
const MAX_LISTING_FILE_BYTES = 10 * 1024 * 1024;
const MAX_PROCESSED_IMAGE_BYTES = 1024 * 1024;
const MAX_LISTING_IMAGES = 5;

async function prepareListingImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or WebP image.');
  }
  if (file.size > MAX_LISTING_FILE_BYTES) {
    throw new Error('Choose images smaller than 10 MB each.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const loadedImage = new Image();
      loadedImage.onload = () => resolve(loadedImage);
      loadedImage.onerror = () => reject(new Error('This image could not be opened. Try another photo.'));
      loadedImage.src = objectUrl;
    });

    let width = image.naturalWidth;
    let height = image.naturalHeight;
    const initialScale = Math.min(1, 1280 / Math.max(width, height));
    width = Math.max(1, Math.round(width * initialScale));
    height = Math.max(1, Math.round(height * initialScale));

    for (const quality of [0.82, 0.72, 0.62, 0.55]) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser could not process this image.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);

      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_PROCESSED_IMAGE_BYTES) {
        return await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('Unable to prepare this image for upload.'));
          reader.readAsDataURL(blob);
        });
      }

      width = Math.max(1, Math.round(width * 0.8));
      height = Math.max(1, Math.round(height * 0.8));
    }

    throw new Error('This image is too large to upload. Choose a smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function AddListingPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    title: '', description: '', category: '', condition: '',
    type: 'sell', price: '', original_price: '', rent_period: 'day',
    tags: '', meetup_location: '', images: [],
  });

  if (!user) { navigate('/auth'); return null; }

  const update = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleImageUpload = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    if (form.images.length + files.length > MAX_LISTING_IMAGES) {
      setError(`Choose up to ${MAX_LISTING_IMAGES} photos.`);
      return;
    }

    setUploadingImages(true);
    setError('');
    try {
      const images = [];
      for (const file of files) images.push(await prepareListingImage(file));
      setForm(current => ({ ...current, images: [...current.images, ...images] }));
    } catch (uploadError) {
      setError(uploadError.message || 'Unable to process these images.');
    } finally {
      setUploadingImages(false);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError('');
    try {
      const tags = form.tags ? form.tags.split(',').map(t => t.trim()).filter(Boolean) : [];
      await api.createListing({
        title: form.title,
        description: form.description,
        category: form.category,
        condition: form.condition,
        type: form.type,
        price: Number(form.price),
        original_price: form.original_price ? Number(form.original_price) : null,
        rent_period: form.type === 'rent' ? form.rent_period : null,
        tags,
        meetup_location: form.meetup_location,
        images: form.images,
      });
      setSubmitted(true);
      setTimeout(() => navigate('/feed'), 2500);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const canNext = () => {
    if (step === 0) return form.title && form.category;
    if (step === 1) return form.description && form.condition;
    if (step === 2) return form.price;
    return true;
  };

  if (submitted) {
    return (
      <div className="add-page">
        <div className="success-screen">
          <div className="success-orb"/>
          <div className="success-icon"><CheckCircle size={64}/></div>
          <h2>Listing Published! 🎉</h2>
          <p>Your item is now live on CampZaar. Students can find and message you.</p>
          <div className="success-dots">
            {[0,0.2,0.4].map((d,i) => <div key={i} className="dot-loading" style={{ animationDelay: `${d}s` }}/>)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="add-page">
      <div className="add-container">
        <button className="back-btn" onClick={() => navigate(-1)}>
          <ChevronLeft size={20}/><span>Back</span>
        </button>
        <h1 className="add-title">Add <span className="gradient-text">Listing</span></h1>
        <p className="add-sub">Reach thousands of students on your campus</p>

        <div className="step-progress">
          {steps.map((s, i) => (
            <React.Fragment key={s}>
              <button className={`step-item ${i === step ? 'active' : ''} ${i < step ? 'done' : ''}`}
                onClick={() => i < step && setStep(i)}>
                <div className="step-circle">{i < step ? <CheckCircle size={14}/> : i+1}</div>
                <span className="step-label">{s}</span>
              </button>
              {i < steps.length-1 && <div className={`step-line ${i < step ? 'done' : ''}`}/>}
            </React.Fragment>
          ))}
        </div>

        <div className="step-content">
          {step === 0 && (
            <div className="form-section">
              <h3 className="form-section-title">What are you selling?</h3>
              <div className="image-upload-area">
                <div className="upload-placeholder">
                  <Camera size={36}/>
                  <p>{uploadingImages ? 'Preparing photos...' : 'Add photos from your device'}</p>
                  <span>JPG, PNG, or WebP · up to {MAX_LISTING_IMAGES} photos</span>
                  <input
                    id="listing-images"
                    className="listing-image-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={uploadingImages || form.images.length >= MAX_LISTING_IMAGES}
                    onChange={handleImageUpload}
                  />
                  <label
                    className={`photo-select-btn ${uploadingImages || form.images.length >= MAX_LISTING_IMAGES ? 'disabled' : ''}`}
                    htmlFor="listing-images"
                  >
                    Choose photos
                  </label>
                </div>
                {form.images.length > 0 && (
                  <div className="uploaded-image-grid">
                    {form.images.map((image, index) => (
                      <div className="uploaded-image" key={`${index}-${image.length}`}>
                        <img src={image} alt={`Listing photo ${index + 1}`} />
                        <button
                          type="button"
                          className="remove-uploaded-image"
                          aria-label={`Remove photo ${index + 1}`}
                          onClick={() => setForm(current => ({
                            ...current,
                            images: current.images.filter((_, imageIndex) => imageIndex !== index),
                          }))}
                        >
                          <X size={15}/>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {error && <div className="auth-error" role="alert">⚠️ {error}</div>}
              <div className="form-field">
                <label className="form-label">Title *</label>
                <input className="form-input" placeholder="e.g. MacBook Pro M2 - 14 inch"
                  value={form.title} onChange={e => update('title', e.target.value)}/>
              </div>
              <div className="form-field">
                <label className="form-label">Category *</label>
                <div className="category-grid">
                  {categories.filter(c => c.id !== 'all').map(cat => (
                    <button key={cat.id} className={`cat-select ${form.category === cat.id ? 'active' : ''}`}
                      onClick={() => update('category', cat.id)} style={{ '--cat-color': cat.color }}>
                      <span className="cat-select-icon">{cat.icon}</span><span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="form-section">
              <h3 className="form-section-title">Tell us more</h3>
              <div className="form-field">
                <label className="form-label">Description *</label>
                <textarea className="form-textarea" rows={5}
                  placeholder="Describe condition, what's included, reason for selling..."
                  value={form.description} onChange={e => update('description', e.target.value)}/>
              </div>
              <div className="form-field">
                <label className="form-label">Condition *</label>
                <div className="condition-options">
                  {conditions.map(c => (
                    <button key={c} className={`condition-btn ${form.condition === c ? 'active' : ''}`}
                      onClick={() => update('condition', c)}>{c}</button>
                  ))}
                </div>
              </div>
              <div className="form-field">
                <label className="form-label">Tags (comma separated)</label>
                <input className="form-input" placeholder="e.g. Apple, M2, 512GB"
                  value={form.tags} onChange={e => update('tags', e.target.value)}/>
              </div>
              <div className="form-field">
                <label className="form-label">Meetup Location</label>
                <input className="form-input" placeholder="e.g. Library Gate, Main Campus"
                  value={form.meetup_location} onChange={e => update('meetup_location', e.target.value)}/>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="form-section">
              <h3 className="form-section-title">Set your price</h3>
              <div className="type-toggle">
                <button className={`type-btn ${form.type === 'sell' ? 'active' : ''}`} onClick={() => update('type','sell')}>🏷️ Sell</button>
                <button className={`type-btn ${form.type === 'rent' ? 'active' : ''}`} onClick={() => update('type','rent')}>📅 Rent</button>
              </div>
              <div className="form-field">
                <label className="form-label">Price (₹) *</label>
                <div className="price-input-wrap">
                  <span className="price-symbol">₹</span>
                  <input className="form-input price-input" type="number" placeholder="0"
                    value={form.price} onChange={e => update('price', e.target.value)}/>
                </div>
              </div>
              {form.type === 'sell' && (
                <div className="form-field">
                  <label className="form-label">Original Price (₹) — optional</label>
                  <div className="price-input-wrap">
                    <span className="price-symbol">₹</span>
                    <input className="form-input price-input" type="number" placeholder="0"
                      value={form.original_price} onChange={e => update('original_price', e.target.value)}/>
                  </div>
                </div>
              )}
              {form.type === 'rent' && (
                <div className="form-field">
                  <label className="form-label">Rent Period</label>
                  <div className="condition-options">
                    {['day','week','month'].map(p => (
                      <button key={p} className={`condition-btn ${form.rent_period === p ? 'active' : ''}`}
                        onClick={() => update('rent_period', p)}>Per {p}</button>
                    ))}
                  </div>
                </div>
              )}
              <div className="price-tips">
                <h4 className="tips-title">💡 Pricing Tips</h4>
                <ul className="tips-list">
                  <li>Electronics: 40-60% of original price</li>
                  <li>Books: 30-50% of cover price</li>
                  <li>Furniture: 20-40% of purchase price</li>
                </ul>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="form-section preview-section">
              <h3 className="form-section-title">Review your listing</h3>
              <div className="preview-card">
                <div className="preview-img">
                  {form.images.length > 0
                    ? <img src={form.images[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <div className="preview-img-placeholder">📷</div>}
                </div>
                <div className="preview-info">
                  <div className={`preview-type ${form.type}`}>{form.type === 'rent' ? '📅 For Rent' : '🏷️ For Sale'}</div>
                  <h3 className="preview-title">{form.title || 'Your Item'}</h3>
                  <div className="preview-price">₹{form.price ? Number(form.price).toLocaleString() : '0'}{form.type === 'rent' && <span>/{form.rent_period}</span>}</div>
                  {form.condition && <div className="preview-condition">{form.condition}</div>}
                  {form.description && <p className="preview-desc">{form.description}</p>}
                </div>
              </div>
              {error && <div className="auth-error" style={{ marginTop: 12 }} role="alert">⚠️ {error}</div>}
              <div className="preview-note"><CheckCircle size={15}/><span>By publishing, you agree to CampZaar community guidelines</span></div>
            </div>
          )}
        </div>

        <div className="step-nav">
          {step > 0 && <button className="btn-ghost prev-btn" onClick={() => setStep(s => s-1)}>Previous</button>}
          {step < steps.length-1 ? (
            <button className="btn-primary next-btn" onClick={() => setStep(s => s+1)} disabled={!canNext()}>Continue →</button>
          ) : (
            <button className="btn-primary next-btn publish-btn" onClick={handleSubmit} disabled={submitting}>
              {submitting ? <span className="btn-spinner"/> : '🚀 Publish Listing'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
