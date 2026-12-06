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
  status:String, created:String
},{strict:false}));

// ===== EMAIL OTP - BREVO API =====
const otps = {};

async function sendOtpEmail(toEmail, otp) {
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
      subject: 'Triumph Games - Your Booking OTP is ' + otp,
      htmlContent: '<div style="font-family:sans-serif;padding:20px"><h2>Triumph Games</h2><p>Your booking OTP is:</p><h1 style="letter-spacing:5px;color:#C9A227">' + otp + '</h1><p>Valid for 5 minutes. Do not share this code.</p></div>'
    })
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error('Brevo: ' + res.status + ' ' + t);
  }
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

app.get('/api/games', async (req,res)=>{ res.json(await Game.find().sort({_id:1})); });
app.post('/api/games', async (req,res)=>{ const g = new Game(req.body); await g.save(); res.json(g); });
app.put('/api/games/:id', async (req,res)=>{ res.json(await Game.findByIdAndUpdate(req.params.id, req.body, {new:true})); });
app.delete('/api/games/:id', async (req,res)=>{ await Game.findByIdAndDelete(req.params.id); res.json({ok:true}); });

app.get('/api/settings', async (req,res)=>{ let s = await Setting.findOne(); if(!s){ s = await new Setting({email:'yourbusiness@email.com', areas:'Loni Kalbhor, Hadapsar, Fatima Nagar', upi:'yourupi@bank', adminPass:'triumph123'}).save(); } res.json(s); });
app.post('/api/settings', async (req,res)=>{ let s = await Setting.findOne(); if(s) Object.assign(s, req.body); else s = new Setting(req.body); await s.save(); res.json(s); });

app.get('/api/bookings', async (req,res)=>{ res.json(await Booking.find().sort({created:-1})); });
app.post('/api/bookings', async (req,res)=>{ const b = new Booking(req.body); await b.save(); res.json(b); });
app.put('/api/bookings/:id', async (req,res)=>{ res.json(await Booking.findOneAndUpdate({id:req.params.id}, req.body, {new:true})); });
app.delete('/api/bookings/:id', async (req,res)=>{ await Booking.findOneAndDelete({id:req.params.id}); res.json({ok:true}); });

// ===== Gemini AI Chat - Auto Fallback (Kabhi Fail Nahi Hoga) =====
app.post('/api/chat', async (req, res) => {
  try {
    const { message, games, settings } = req.body;
    const prompt = `Tu Triumph Games ka helpful assistant hai, Pune me game rental business ke liye.
    Business info: Areas - ${settings?.areas || 'Loni Kalbhor, Hadapsar, Fatima Nagar'}, UPI - ${settings?.upi || 'yourupi@bank'}, Timing 10 AM - 10 PM.
    Games: ${JSON.stringify(games || [])}
    Rules: Deposit refundable hai, ID proof chahiye, late fee ₹100/day, damage deposit se katega.
    Customer ka sawaal: ${message}
    Short, friendly, Hinglish/Hindi-English mix me jawab de, jaise ek real insaan baat karta hai. Sirf business ke baare me baat kar.`;

    const models = ['gemini-3.0-flash', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];
    let reply = null;
    for (const m of models) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_KEY },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
        });
        const data = await r.json();
        console.log('Trying', m, 'status:', r.status);
        reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (reply) { console.log('SUCCESS with', m); break; }
      } catch(e) { console.log('Fail', m, e.message); }
    }
    res.json({ reply: reply || "Sorry, samajh nahi aaya, dobara bolo?" });
  } catch(e) {
    console.log('Chat error:', e);
    res.json({ reply: "Server busy hai, thodi der me try karo ya Talk to support dabao." });
  }
});

app.get('/', (req,res)=> res.send('Triumph Backend Running'));
const PORT = process.env.PORT || 10000;
app.listen(PORT, ()=> console.log('Running on '+PORT));
