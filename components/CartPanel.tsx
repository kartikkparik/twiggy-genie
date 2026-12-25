'use client';

import type { Cart } from './dashboard-types';
import { inr } from './dashboard-types';
import DishArt from './DishArt';
import { EmptyCartArt } from './EmptyArt';
import { IconAlert, IconClock, IconTrash } from './Icons';

export default function CartPanel({
  cart,
  busy,
  onClear,
  onViewMenu,
}: {
  cart: Cart;
  busy: boolean;
  onClear: () => void;
  onViewMenu?: () => void;
}) {
  const count = cart.item_count;

  return (
    <section className="d-card d-cart" aria-label="Your cart">
      <header className="d-card-head">
        <div className="d-card-title-row">
          <h2 className="d-card-title">Your cart</h2>
          {!cart.empty && (
            <span key={`${count}-${cart.total}`} className="d-count-pill d-pop">
              {count} {count === 1 ? 'item' : 'items'}
            </span>
          )}
        </div>
        {!cart.empty && cart.restaurant && (
          <div className="d-cart-rest">
            <span className="d-cart-rest-name">{cart.restaurant.name}</span>
            {cart.restaurant.cuisine && <span className="d-cart-rest-cuisine">{cart.restaurant.cuisine}</span>}
            {!cart.restaurant.is_open && <span className="d-badge d-badge-red">Closed</span>}
          </div>
        )}
      </header>

      {cart.empty ? (
        <div className="d-empty d-empty-cart">
          <EmptyCartArt />
          <h3 className="d-empty-title">Your cart is empty</h3>
          <p className="d-empty-text">
            Tell Genie what you are craving. Any dish it adds will show up here right away.
          </p>
          {onViewMenu && (
            <button type="button" className="d-btn d-btn-soft d-btn-sm" onClick={onViewMenu}>
              Ask Genie for ideas
            </button>
          )}
        </div>
      ) : (
        <>
          <ul className="d-cart-list">
            {cart.items.map((item) => (
              <li className="d-cart-item" key={item.dish_id}>
                <DishArt name={item.name} size={48} />
                <div className="d-cart-item-body">
                  <div className="d-cart-item-top">
                    <span className={`d-veg-dot ${item.veg_type === 'veg' ? 'is-veg' : 'is-nonveg'}`} aria-label={item.veg_type === 'veg' ? 'Vegetarian' : 'Non-vegetarian'} />
                    <span className="d-cart-item-name">{item.name}</span>
                  </div>
                  <p className="d-cart-item-meta">
                    {inr(item.unit_price)} each
                    {item.spice_level > 0 ? ` · spice ${item.spice_level}/5` : ''}
                  </p>
                  <p className={`d-cart-item-allergen ${item.allergens.length ? 'has' : ''}`}>
                    {item.allergens.length
                      ? `Contains: ${item.allergens.join(', ')}`
                      : 'No listed allergens'}
                  </p>
                </div>
                <div className="d-cart-item-side">
                  <span className="d-qty">×{item.quantity}</span>
                  <span className="d-cart-line-total">{inr(item.line_total)}</span>
                </div>
              </li>
            ))}
          </ul>

          <dl className="d-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{inr(cart.subtotal)}</dd>
            </div>
            <div>
              <dt>Delivery fee</dt>
              <dd>{inr(cart.delivery_fee)}</dd>
            </div>
            <div>
              <dt>GST (5%)</dt>
              <dd>{inr(cart.tax)}</dd>
            </div>
            <div className="d-totals-grand">
              <dt>Total</dt>
              <dd key={cart.total} className="d-pop">
                {inr(cart.total)}
              </dd>
            </div>
          </dl>

          <div className="d-eta-row">
            <IconClock size={15} />
            <span>
              Estimated delivery <strong>~{cart.eta_minutes} min</strong>
            </span>
          </div>

          {cart.over_limit && (
            <div className="d-guard-warn">
              <IconAlert size={16} />
              <span>
                Above {inr(cart.over_limit_threshold)}: Genie will ask you one more time before placing this
                order.
              </span>
            </div>
          )}
          {cart.warnings.map((w) => (
            <div className="d-guard-warn" key={w}>
              <IconAlert size={16} />
              <span>{w}</span>
            </div>
          ))}

          <button type="button" className="d-btn d-btn-quiet d-btn-block" onClick={onClear} disabled={busy}>
            <IconTrash size={15} />
            {busy ? 'Working…' : 'Clear cart'}
          </button>
        </>
      )}
    </section>
  );
}
