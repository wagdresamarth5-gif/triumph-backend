const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const app = express();
app.use(cors());
app.use(express.json({limit:'2mb'}));

mongoose.connect(process.env.MONGO_URI).then(()=>console.log('Mongo Connected')).catch(e=>console.log(e));

const Game = mongoose.model('Game', new mongoose.Schema({
  name:String, image:String, description:String, items:[String],
  price:Number, deposit:Number, category:String, available:Boolean
},{strict:false}));

const Setting = mongoose.model('Setting', new mongoose.Schema({
  email:String, upi:String, areas:String, endpoint:String, adminPass:String
},{strict:false}));

const Booking = mongoose.model('Booking', new mongoose.Schema({
  id:String, gameId:String, gameName:String, date:String, days:Number,
  rent:Number, deposit:Number, name:String, phone:String, email:String, emailVerified:Boolean, address:String,
  status:String, created:String,
  payUTR:String, payScreenshot:String, payStatus:String, payAmount:Number,
  referral:String, loyalty:Boolean, discount:Number, cartItems:[String]
},{strict:false}));

// ===== EMAIL - BREVO API - GENERIC FUNCTION =====
async function sendBrevoMail(toEmail, subject, htmlContent) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'accept': 'application/json',
      'api-key': process.env.BREVO_API_KEY,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      sender: { name: 'Triumph Games', email: process.env.BREVO_FROM },
      to: [{ email: toEmail }],
      subject: subject,
      htmlContent: htmlContent
    })
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error('Brevo: ' + res.status + ' ' + t);
  }
  return true;
}

// ===== EMAIL OTP - BREVO API =====
const otps = {};

async function sendOtpEmail(toEmail, otp) {
  await sendBrevoMail(toEmail, 'Triumph Games - Your Booking OTP is ' + otp,
    '<div style="font-family:sans-serif;padding:20px"><h2>Triumph Games</h2><p>Your booking OTP is:</p><h1 style="letter-spacing:5px;color:#C9A227">' + otp + '</h1><p>Valid for 5 minutes. Do not share this code.</p></div>'
  );
}

app.post('/api/send-otp', async (req, res) => {
  const { email } = req.body;
  if(!email || !email.includes('@')) return res.json({ok:false, error:'Invalid email'});
  const otp = Math.floor(100000 + Math.random()*900000).toString();
  otps[email] = { otp, time: Date.now() };
  try {
    await sendOtpEmail(email, otp);
    res.json({ok:true});
  } catch(e){ console.log('OTP Mail Error:', e.message); res.json({ok:false, error: e.message}) }
});

app.post('/api/verify-otp', (req,res)=>{
  const { email, otp } = req.body;
  const saved = otps[email];
  if(saved && saved.otp === String(otp) && Date.now() - saved.time < 5*60*1000){
    delete otps[email];
    res.json({ok:true});
  } else res.json({ok:false});
});

// ===== ORDER CONFIRMATION MAIL =====
async function sendBookingEmail(data) {
  const { email, name, bookingId, gameName, date, days, total } = data;
  if(!email) return;
  const html = `
  <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:20px;border:1px solid #eee;border-radius:12px">
    <h2 style="color:#111">Hi ${name}, Your Booking is Confirmed!</h2>
    <p>Thank you for booking with <b>Triumph Games</b>.</p>
    <div style="background:#F7F4EF;padding:15px;border-radius:10px">
      <p><b>Booking ID:</b> ${bookingId}<br>
      <b>Game:</b> ${gameName}<br>
      <b>Date:</b> ${date} - ${days} day(s)<br>
      <b>Total:</b> Rs.${total}</p>
    </div>
    <p>Please complete payment if pending. You can track your booking from Track Booking option on our website.</p>
    <p>We will call you before delivery.</p>
    <p style="color:#888;font-size:13px">- Team Triumph Games, Loni Kalbhor, Pune</p>
  </div>`;
  await sendBrevoMail(email, `Booking Confirmed - ${bookingId} | Triumph Games`, html);
}

app.post('/api/send-booking-email', async (req, res) => {
  try { await sendBookingEmail(req.body); res.json({ok:true}); }
  catch(e){ console.log('Booking Mail Error:', e.message); res.json({ok:false, error:e.message}); }
});

// ===== RETURN THANK YOU + RATE US MAIL =====
async function sendReturnEmail(data) {
  const { email, name, bookingId, gameName } = data;
  if(!email) return;
  const siteLink = process.env.SITE_URL || 'https://your-website-link.com';
  const html = `
  <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:20px;border:1px solid #eee;border-radius:12px">
    <h2 style="color:#111">Thank You For Choosing Triumph Games!</h2>
    <p>Hi ${name},</p>
    <p>Your rented game <b>${gameName}</b> (Booking ID: ${bookingId}) has been returned successfully. Your deposit will be refunded shortly after inspection.</p>
    <p>Did you enjoy the game? Please take 1 minute to rate us:</p>
    <a href="${siteLink}/#reviews" style="display:inline-block;background:#C9A227;padding:12px 22px;border-radius:20px;color:#000;text-decoration:none;font-weight:bold;">Rate Us Now</a>
    <p style="margin-top:20px">Share your code <b>TRIUMPH50</b> with friends and get Rs.50 OFF on next booking.</p>
    <p style="color:#888;font-size:13px">- Team Triumph Games</p>
  </div>`;
  await sendBrevoMail(email, `Thank You, ${name}! Rate Your Experience | Triumph Games`, html);
}

app.post('/api/send-return-email', async (req, res) => {
  try { await sendReturnEmail(req.body); res.json({ok:true}); }
  catch(e){ console.log('Return Mail Error:', e.message); res.json({ok:false, error:e.message}); }
});

app.get('/api/games', async (req,res)=>{ res.json(await Game.find().sort({_id:1})); });
app.post('/api/games', async (req,res)=>{ const g = new Game(req.body); await g.save(); res.json(g); });
app.put('/api/games/:id', async (req,res)=>{ res.json(await Game.findByIdAndUpdate(req.params.id, req.body, {new:true})); });
app.delete('/api/games/:id', async (req,res)=>{ await Game.findByIdAndDelete(req.params.id); res.json({ok:true}); });

app.get('/api/settings', async (req,res)=>{ let s = await Setting.findOne(); if(!s){ s = await new Setting({email:'yourbusiness@email.com', areas:'Loni Kalbhor, Hadapsar, Fatima Nagar', upi:'yourupi@bank', adminPass:'triumph123'}).save(); } res.json(s); });
app.post('/api/settings', async (req,res)=>{ let s = await Setting.findOne(); if(s) Object.assign(s, req.body); else s = new Setting(req.body); await s.save(); res.json(s); });

app.get('/api/bookings', async (req,res)=>{ res.json(await Booking.find().sort({created:-1})); });

// Booking bante hi Auto Order Confirmation Mail
app.post('/api/bookings', async (req,res)=>{
  const b = new Booking(req.body); await b.save();
  // Auto mail - frontend se bhi aayega to double nahi jayega kyunki frontend wala catch me chala jayega, lekin safe ke liye yaha se bhej rahe hai
  try {
    const total = (Number(b.rent||0) + Number(b.deposit||0));
    await sendBookingEmail({ email:b.email, name:b.name, bookingId:b.id, gameName:b.gameName, date:b.date, days:b.days, total });
  } catch(e){ console.log('Auto Booking Mail Failed:', e.message); }
  res.json(b);
});

// Status Returned hote hi Auto Thank You Mail
app.put('/api/bookings/:id', async (req,res)=>{
  const old = await Booking.findOne({id:req.params.id});
  const updated = await Booking.findOneAndUpdate({id:req.params.id}, req.body, {new:true});
  try {
    if(updated && req.body.status === 'Returned' && old && old.status !== 'Returned'){
      await sendReturnEmail({ email: updated.email, name: updated.name, bookingId: updated.id, gameName: updated.gameName });
    }
  } catch(e){ console.log('Auto Return Mail Failed:', e.message); }
  res.json(updated);
});
app.delete('/api/bookings/:id', async (req,res)=>{ await Booking.findOneAndDelete({id:req.params.id}); res.json({ok:true}); });

// ===== Groq AI Chat + Smart Local Fallback - English Version =====
app.post('/api/chat', async (req, res) => {
  try {
    const { message, games, settings } = req.body;
    const msg = (message || '').toLowerCase();
    const list = games || [];
    const findGame = list.find(g => {
      const n = (g.name || '').toLowerCase();
      const first = n.split(' ')[0];
      return msg.includes(n) || (first.length > 2 && msg.includes(first));
    });
    let localReply = null;
    if (findGame) {
      localReply = `${findGame.name} - Rent: Rs.${findGame.price}/day, Deposit: Rs.${findGame.deposit} (refundable). It is available! Press Book Now above to book it.`;
    } else if (msg.includes('price') || msg.includes('rate') || msg.includes('rent') || msg.includes('charge') || msg.includes('cost') || msg.includes('cheap') || msg.includes('list') || msg.includes('how much')) {
      localReply = `Our popular games:\n` + list.slice(0, 6).map(g => `${g.name} - Rent Rs.${g.price}, Deposit Rs.${g.deposit}`).join('\n') + `\nWhich game price do you want? Tell me the name.`;
    } else if (msg.includes('deposit')) {
      localReply = `Deposit is fully refundable! You will get the full deposit back when you return the game in good condition. If there is any damage, the amount will be deducted from the deposit.`;
    } else if (msg.includes('area') || msg.includes('deliver') || msg.includes('location') || msg.includes('pune') || msg.includes('where') || msg.includes('available')) {
      localReply = `We deliver in: ${settings?.areas || 'Loni Kalbhor, Hadapsar, Fatima Nagar'}. Timing is 10 AM - 10 PM. Book today and you can get it tomorrow!`;
    } else if (msg.includes('payment') || msg.includes('upi') || msg.includes('pay')) {
      localReply = `You can pay via UPI: ${settings?.upi || 'yourupi@bank'}. At the time of booking, you need to pay rent + deposit.`;
    } else if (msg.includes('hi') || msg.includes('hello') || msg.includes('hey') || msg.includes('namaste')) {
      localReply = `Hello! Welcome to Triumph Games! Which game do you want on rent? Poker, Carrom, PS5 - all are available. Tell me what you need?`;
    } else if (msg.includes('late') || msg.includes('return')) {
      localReply = `Late return charge is Rs.100/day. If you return on time, you will get your full deposit back.`;
    } else if (msg.includes('book') || msg.includes('booking') || msg.includes('how to')) {
      localReply = `Booking is very easy! Select a game > Press Book Now > Select Date + Days > Fill your details > Verify OTP > Done! Keep your ID proof ready.`;
    } else if (msg.includes('id') || msg.includes('proof') || msg.includes('document')) {
      localReply = `ID proof is required for booking - Aadhar or Driving License will work. You need to show it at the time of delivery.`;
    } else if (msg.includes('cart')) {
      localReply = `Yes! You can add multiple games to your Cart and book them together. Press Add to Cart on any game, then open the Cart to checkout. You can also increase quantity with + / - buttons.`;
    }
    const prompt = `You are the helpful assistant for Triumph Games, a game rental business in Pune.
    Business info: Areas - ${settings?.areas || 'Loni Kalbhor, Hadapsar, Fatima Nagar'}, UPI - ${settings?.upi || 'yourupi@bank'}, Timing 10 AM - 10 PM.
    Games: ${JSON.stringify(list)}
    Rules: Deposit is refundable, ID proof is required, late fee Rs.100/day, damage will be deducted from deposit.
    Customer question: ${message}
    Reply in short, friendly, clear English, like a real human. Do not use **. Talk only about the business.`;
    const models = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
    for (const m of models) {
      try {
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` },
          body: JSON.stringify({ model: m, messages: [{ role: 'user', content: prompt }], temperature: 0.7, max_tokens: 300 })
        });
        const data = await r.json();
        console.log('Groq trying', m, 'status:', r.status);
        const reply = data.choices?.[0]?.message?.content;
        if (reply) return res.json({ reply: reply.replace(/\*\*/g, '') });
      } catch(e) { console.log('Groq fail', m); }
    }
    if (localReply) return res.json({ reply: localReply });
    return res.json({ reply: "Tell me which game do you want? Poker Set, Carrom, PS5 - all are available. Ask me about price or booking, I will tell you!" });
  } catch(e) {
    console.log('Chat error:', e);
    res.json({ reply: "Tell me which game do you want? Ask me about price, deposit or delivery!" });
  }
});

app.get('/', (req,res)=> res.send('Triumph Backend Running'));
const PORT = process.env.PORT || 10000;
app.listen(PORT, ()=> console.log('Running on '+PORT));
