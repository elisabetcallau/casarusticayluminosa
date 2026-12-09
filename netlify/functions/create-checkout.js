const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  try {
    const { nights, checkIn, checkOut, guests, total, arrival, pets, msg, children, babies, phone, name, email } = JSON.parse(event.body);

    // Estada màxima: 31 nits (també es comprova al servidor)
    if (Number(nights) > 31) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'La estada màxima és de 31 nits.' }),
      };
    }

    // El preu total ja inclou el 10 % d'IVA (estades de 30 nits o menys).
    // El client paga exactament el mateix; només es mostra desglossat.
    const IVA_RATE = 0.10;
    const totalCents = Math.round(total * 100);
    const applyIva = Number(nights) <= 30;
    const baseCents = applyIva ? Math.round(totalCents / (1 + IVA_RATE)) : totalCents;
    const ivaCents = totalCents - baseCents; // base + IVA = total, sempre exacte

    const stayDescription = `${checkIn} → ${checkOut} · ${nights} nit${nights > 1 ? 's' : ''} · ${guests} hoste${guests > 1 ? 's' : ''}`;

    const lineItems = [{
      price_data: {
        currency: 'eur',
        product_data: {
          name: applyIva
            ? 'Allotjament / Alojamiento (base imposable)'
            : 'Casa Rústica y Luminosa — Delta de l\'Ebre',
          description: stayDescription,
        },
        unit_amount: baseCents,
      },
      quantity: 1,
    }];

    if (applyIva && ivaCents > 0) {
      lineItems.push({
        price_data: {
          currency: 'eur',
          product_data: { name: 'IVA 10 %' },
          unit_amount: ivaCents,
        },
        quantity: 1,
      });
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: lineItems,
      mode: 'payment',
      success_url: `${event.headers.origin || 'https://casarusticayluminosa.netlify.app'}/success.html?session_id={CHECKOUT_SESSION_ID}&value=${(totalCents / 100).toFixed(2)}`,
      cancel_url: `${event.headers.origin || 'https://casarusticayluminosa.netlify.app'}/#reserva`,
      payment_intent_data: {
        description: `Reserva Casa Rústica y Luminosa: ${checkIn} → ${checkOut}`,
        metadata: {
          check_in: checkIn,
          check_out: checkOut,
          nights: String(nights),
          base_eur: (baseCents / 100).toFixed(2),
          iva_eur: (ivaCents / 100).toFixed(2),
          total_eur: (totalCents / 100).toFixed(2),
          adults: String(guests),
          children: String(children || 0),
          babies: String(babies || 0),
          arrival_time: arrival || '',
          pets: pets || 'Sin mascotas',
          message: msg || '',
          phone: phone || '',
          guest_name: name || '',
          guest_email: email || '',
        },
      },
    });

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: session.url }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message }),
    };
  }
};
