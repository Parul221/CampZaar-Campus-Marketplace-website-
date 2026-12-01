import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Rocket } from 'lucide-react';
import { api } from '../services/api';
import './AddStartupPage.css';

const initialForm = {
  name: '', tagline: '', description: '', category: '', stage: '',
  raised: '', looking_for: '', website: '', tags: '',
};

export default function AddStartupPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (field, value) => setForm(current => ({ ...current, [field]: value }));

  const submit = async event => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.createStartup({
        ...form,
        tags: form.tags.split(',').map(tag => tag.trim()).filter(Boolean),
      });
      navigate('/startups');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="add-startup-page">
      <section className="add-startup-card">
        <button className="back-btn" type="button" onClick={() => navigate('/startups')}>
          <ArrowLeft size={18} /> Back to startups
        </button>
        <div className="add-startup-heading">
          <span className="add-startup-icon"><Rocket size={22} /></span>
          <div>
            <h1>Share your startup</h1>
            <p>Introduce your student venture to the CampZaar community.</p>
          </div>
        </div>
        {error && <div className="add-startup-error" role="alert">{error}</div>}
        <form className="add-startup-form" onSubmit={submit}>
          <label>
            Startup name
            <input value={form.name} onChange={event => update('name', event.target.value)} required maxLength={80} />
          </label>
          <label>
            One-line tagline
            <input value={form.tagline} onChange={event => update('tagline', event.target.value)} required maxLength={140} />
          </label>
          <label className="add-startup-full">
            What are you building?
            <textarea value={form.description} onChange={event => update('description', event.target.value)} required rows={5} maxLength={3000} />
          </label>
          <label>
            Category
            <select value={form.category} onChange={event => update('category', event.target.value)} required>
              <option value="">Choose category</option>
              {['EdTech', 'FoodTech', 'Marketplace', 'FinTech', 'HealthTech', 'SaaS', 'Other'].map(category =>
                <option key={category} value={category}>{category}</option>
              )}
            </select>
          </label>
          <label>
            Stage
            <select value={form.stage} onChange={event => update('stage', event.target.value)} required>
              <option value="">Choose stage</option>
              {['Idea', 'Prototype', 'MVP', 'Early traction', 'Growth'].map(stage =>
                <option key={stage} value={stage}>{stage}</option>
              )}
            </select>
          </label>
          <label>
            Funding raised
            <input value={form.raised} onChange={event => update('raised', event.target.value)} placeholder="e.g. Bootstrapped" maxLength={80} />
          </label>
          <label>
            Looking for
            <input value={form.looking_for} onChange={event => update('looking_for', event.target.value)} placeholder="e.g. Co-founders, feedback" maxLength={120} />
          </label>
          <label>
            Website
            <input type="url" value={form.website} onChange={event => update('website', event.target.value)} placeholder="https://" />
          </label>
          <label className="add-startup-full">
            Tags <span>(comma separated)</span>
            <input value={form.tags} onChange={event => update('tags', event.target.value)} placeholder="e.g. student, climate, AI" />
          </label>
          <button className="btn-primary add-startup-submit" type="submit" disabled={submitting}>
            {submitting ? 'Publishing…' : 'Publish startup'}
          </button>
        </form>
      </section>
    </main>
  );
}
