import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Check, CalendarDays } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import './RentalsPage.css';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const today = new Date();
const dateKey = (year, month, day) => `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const monthKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

function MiniCalendar({ selected, unavailable, visibleMonth, onMonthChange, onSelect }) {
  const [year, month] = visibleMonth.split('-').map(Number);
  const monthIndex = month - 1;
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];
  const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate());

  const changeMonth = delta => {
    const next = new Date(year, monthIndex + delta, 1);
    onMonthChange(monthKey(next));
  };

  return (
    <div className="mini-calendar">
      <div className="cal-header">
        <button className="cal-nav" type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>
          <ChevronLeft size={18} />
        </button>
        <span className="cal-month-label">{MONTHS[monthIndex]} {year}</span>
        <button className="cal-nav" type="button" aria-label="Next month" onClick={() => changeMonth(1)}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="cal-days-header">{DAYS.map(day => <span key={day} className="cal-day-name">{day}</span>)}</div>
      <div className="cal-grid">
        {cells.map((day, index) => {
          const key = day ? dateKey(year, monthIndex, day) : '';
          const isUnavailable = unavailable.includes(key);
          const isPast = day && key < todayKey;
          return (
            <button
              key={index}
              type="button"
              className={`cal-cell ${!day ? 'empty' : ''} ${selected.includes(key) ? 'selected' : ''} ${isPast ? 'past' : ''} ${isUnavailable ? 'unavailable' : ''}`}
              disabled={!day || isPast || isUnavailable}
              aria-pressed={selected.includes(key)}
              aria-label={day ? `${key}${isUnavailable ? ', unavailable' : ''}` : undefined}
              onClick={() => onSelect(key)}
            >
              {day}
              {selected.includes(key) && <span className="cal-check"><Check size={8} /></span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function RentalsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [listings, setListings] = useState([]);
  const [activeItem, setActiveItem] = useState(null);
  const [selectedDates, setSelectedDates] = useState([]);
  const [visibleMonth, setVisibleMonth] = useState(monthKey(today));
  const [unavailable, setUnavailable] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api.getListings({ type: 'rent', limit: 50 })
      .then(data => {
        setListings(data.listings);
        setActiveItem(data.listings[0] || null);
      })
      .catch(error => setPageError(error.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!activeItem) {
      setUnavailable([]);
      return;
    }
    let active = true;
    api.getRentalAvailability(activeItem.id, visibleMonth)
      .then(data => { if (active) setUnavailable(data.dates); })
      .catch(error => { if (active) setPageError(error.message); });
    return () => { active = false; };
  }, [activeItem, visibleMonth]);

  const refreshBookings = useCallback(async () => {
    const data = await api.getRentalBookings();
    setBookings(data);
  }, []);

  useEffect(() => {
    if (!user) {
      setBookings([]);
      return;
    }
    refreshBookings().catch(error => setPageError(error.message));
  }, [user, refreshBookings]);

  const toggleDate = date => {
    setSelectedDates(current => current.includes(date)
      ? current.filter(item => item !== date)
      : current.length < 30 ? [...current, date].sort() : current);
  };

  const submitBooking = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    if (!activeItem || selectedDates.length === 0 || bookingLoading) return;
    setBookingLoading(true);
    setPageError('');
    setNotice('');
    try {
      await api.createRentalBooking({ listing_id: activeItem.id, dates: selectedDates });
      setSelectedDates([]);
      setNotice('Request sent. The listing owner can confirm it in your booking activity below.');
      await Promise.all([refreshBookings(), api.getRentalAvailability(activeItem.id, visibleMonth).then(data => setUnavailable(data.dates))]);
    } catch (error) {
      setPageError(error.message);
    } finally {
      setBookingLoading(false);
    }
  };

  const updateBooking = async (id, status) => {
    setPageError('');
    try {
      await api.updateRentalBooking(id, status);
      await refreshBookings();
      if (activeItem) {
        const data = await api.getRentalAvailability(activeItem.id, visibleMonth);
        setUnavailable(data.dates);
      }
    } catch (error) {
      setPageError(error.message);
    }
  };

  const rentPeriod = activeItem?.rent_period || 'day';
  const durationUnits = rentPeriod === 'week'
    ? Math.ceil(selectedDates.length / 7)
    : rentPeriod === 'month'
      ? Math.ceil(selectedDates.length / 30)
      : selectedDates.length;
  const totalPrice = durationUnits * Number(activeItem?.price || 0);

  return (
    <div className="rentals-page">
      <div className="container">
        <h1 className="page-title">Rental <span className="gradient-text">Hub</span></h1>
        <p className="page-sub">Browse real campus rentals and request dates from the listing owner.</p>
        {pageError && <p className="rental-alert" role="alert">{pageError}</p>}
        {notice && <p className="rental-notice" role="status">{notice}</p>}

        {loading ? (
          <div className="rentals-layout"><div className="skeleton" style={{ height: 360 }} /><div className="skeleton" style={{ height: 360 }} /></div>
        ) : listings.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📅</div>
            <h3>No active rentals yet</h3>
            <p>When students list items for rent, they will appear here.</p>
            <button className="btn-primary" onClick={() => navigate(user ? '/add-listing' : '/auth')}>List an item for rent</button>
          </div>
        ) : (
          <div className="rentals-layout">
            <aside className="rentals-sidebar">
              <h3 className="sidebar-title">Available to Rent</h3>
              {listings.map(listing => (
                <button
                  key={listing.id}
                  type="button"
                  className={`rental-item ${activeItem?.id === listing.id ? 'active' : ''}`}
                  onClick={() => { setActiveItem(listing); setSelectedDates([]); setNotice(''); }}
                >
                  <img src={listing.images?.[0] || 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=240&q=80'} alt="" className="rental-item-img" />
                  <div className="rental-item-info">
                    <div className="rental-item-title">{listing.title}</div>
                    <div className="rental-item-price">₹{Number(listing.price).toLocaleString('en-IN')}<span>/{listing.rent_period || 'day'}</span></div>
                  </div>
                </button>
              ))}
            </aside>

            <section className="rentals-main">
              <div className="rental-preview-card">
                <img src={activeItem.images?.[0] || 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=900&q=80'} alt={activeItem.title} className="rental-preview-img" />
                <div className="rental-preview-info">
                  <div className="rental-preview-badge">📅 Available for Rent</div>
                  <h2 className="rental-preview-title">{activeItem.title}</h2>
                  <div className="rental-preview-price">₹{Number(activeItem.price).toLocaleString('en-IN')}<span>/{activeItem.rent_period || 'day'}</span></div>
                  <p className="rental-preview-desc">{activeItem.description}</p>
                  <div className="rental-preview-seller">
                    <div className="small-avatar">{activeItem.seller?.full_name?.split(' ').map(word => word[0]).join('').slice(0, 2).toUpperCase() || '?'}</div>
                    <span>{activeItem.seller?.full_name || 'Campus seller'} · {activeItem.seller?.college || 'Student'}</span>
                  </div>
                </div>
              </div>

              <div className="calendar-section">
                <h3 className="cal-section-title">Select rental dates</h3>
                <p className="cal-section-sub">Unavailable dates are disabled. Select up to 30 days.</p>
                <MiniCalendar
                  selected={selectedDates}
                  unavailable={unavailable}
                  visibleMonth={visibleMonth}
                  onMonthChange={setVisibleMonth}
                  onSelect={toggleDate}
                />
                {selectedDates.length > 0 ? (
                  <div className="booking-summary">
                    <div className="booking-row">
                      <span>₹{Number(activeItem.price).toLocaleString('en-IN')} × {durationUnits} {rentPeriod}{durationUnits === 1 ? '' : 's'}</span>
                      <span>₹{totalPrice.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="booking-divider" />
                    <div className="booking-total"><span>Estimated total</span><span>₹{totalPrice.toLocaleString('en-IN')}</span></div>
                    <p className="booking-disclaimer">No payment is collected here. This sends a reservation request to the owner.</p>
                    <button className="btn-primary book-btn" onClick={submitBooking} disabled={bookingLoading}>
                      {bookingLoading ? 'Sending request…' : user ? 'Request these dates' : 'Sign in to request'}
                    </button>
                  </div>
                ) : (
                  <div className="no-dates"><CalendarDays size={20} /><p>Select available dates to request a rental</p></div>
                )}
              </div>
            </section>
          </div>
        )}

        {user && (
          <section className="rental-bookings">
            <h2>Your booking activity</h2>
            {bookings.length === 0 ? <p>You do not have any rental requests yet.</p> : bookings.map(booking => {
              const isOwner = booking.seller_id === user.id;
              return (
                <article className="rental-booking-card" key={booking.id}>
                  <div>
                    <strong>{booking.listing?.title || 'Rental listing'}</strong>
                    <p>{isOwner ? 'Request from' : 'Owner'} {booking.other_user?.full_name || 'Campus user'} · {booking.dates.join(', ')}</p>
                  </div>
                  <span className={`booking-status ${booking.status}`}>{booking.status}</span>
                  <div className="booking-actions">
                    {isOwner && booking.status === 'pending' && <>
                      <button type="button" onClick={() => updateBooking(booking.id, 'confirmed')}>Confirm</button>
                      <button type="button" onClick={() => updateBooking(booking.id, 'declined')}>Decline</button>
                    </>}
                    {!isOwner && ['pending', 'confirmed'].includes(booking.status) &&
                      <button type="button" onClick={() => updateBooking(booking.id, 'cancelled')}>Cancel request</button>}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}
