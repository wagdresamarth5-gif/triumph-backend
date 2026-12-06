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

// ===== Groq AI Chat + Smart Local Fallback - Kabhi Fail Nahi Hoga =====
app.post('/api/chat', async (req, res) => {
  try {
    const { message, games, settings } = req.body;
    const msg = (message || '').toLowerCase();
    const list = games || [];

    // --- 1. SMART LOCAL ANSWER (AI ke bina bhi chalega) ---
    const findGame = list.find(g => {
      const n = (g.name || '').toLowerCase();
      const first = n.split(' ')[0];
      return msg.includes(n) || (first.length > 2 && msg.includes(first));
    });
    let localReply = null;

    if (findGame) {
      localReply = `${findGame.name} - Rent: Rs.${findGame.price}/day, Deposit: Rs.${findGame.deposit} (refundable). Available hai! Book karne ke liye upar Book Now dabao.`;
    } else if (msg.includes('price') || msg.includes('rate') || msg.includes('kitne') || msg.includes('rent') || msg.includes('kiraya') || msg.includes('charge') || msg.includes('cost') || msg.includes('saste') || msg.includes('list')) {
      localReply = `Hamare popular games:\n` + list.slice(0, 6).map(g => `${g.name} - Rent Rs.${g.price}, Deposit Rs.${g.deposit}`).join('\n') + `\nKis game ka price chahiye? Naam batao.`;
    } else if (msg.includes('deposit')) {
      localReply = `Deposit fully refundable hai! Game sahi salamat wapas karne pe pura deposit wapas mil jayega. Damage hua to uska paisa deposit se katega.`;
    } else if (msg.includes('area') || msg.includes('deliver') || msg.includes('kaha') || msg.includes('location') || msg.includes('pune') || msg.includes('kab') || msg.includes('milega')) {
      localReply = `Hum delivery karte hai: ${settings?.areas || 'Loni Kalbhor, Hadapsar, Fatima Nagar'} me. Timing 10 AM - 10 PM hai. Aaj hi book karo, kal mil jayega!`;
    } else if (msg.includes('payment') || msg.includes('upi') || msg.includes('pay') || msg.includes('paise')) {
      localReply = `Payment UPI se kar sakte ho: ${settings?.upi || 'yourupi@bank'}. Booking ke time rent + deposit pay karna hota hai.`;
    } else if (msg.includes('hi') || msg.includes('hello') || msg.includes('hey') || msg.includes('namaste') || msg.includes('hii')) {
      localReply = `Namaste! Triumph Games me welcome! Kaunsa game rent pe chahiye? Poker, Carrom, PS5 - sab available hai. Batao kya chahiye?`;
    } else if (msg.includes('late') || msg.includes('return') || msg.includes('wapas')) {
      localReply = `Late return pe Rs.100/day late fee lagta hai. Time pe return karne pe pura deposit wapas milega.`;
    } else if (msg.includes('book') || msg.includes('booking') || msg.includes('kaise')) {
      localReply = `Booking bahut easy hai! Game chuno > Book Now dabao > Date + Days chuno > Details bharo > OTP verify karo > Ho gaya! ID proof saath rakhna.`;
    } else if (msg.includes('id') || msg.includes('proof') || msg.includes('document')) {
      localReply = `Booking ke liye ID proof chahiye - Aadhar ya Driving License chalega. Delivery ke time dikhana hai.`;
    }

    // --- 2. GROQ TRY KARO (3 models ek ke baad ek) ---
    const prompt = `Tu Triumph Games ka helpful assistant hai, Pune me game rental business ke liye.
    Business info: Areas - ${settings?.areas || 'Loni Kalbhor, Hadapsar, Fatima Nagar'}, UPI - ${settings?.upi || 'yourupi@bank'}, Timing 10 AM - 10 PM.
    Games: ${JSON.stringify(list)}
    Rules: Deposit refundable hai, ID proof chahiye, late fee Rs.100/day, damage deposit se katega.
    Customer ka sawaal: ${message}
    Short, friendly, Hinglish me jawab de, ** ka use mat kar. Sirf business ke baare me baat kar.`;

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

    // --- 3. AI FAIL HO GAYA TO LOCAL JAWAB BHEJ DO ---
    if (localReply) return res.json({ reply: localReply });
    return res.json({ reply: "Batao kaunsa game chahiye? Poker Set, Carrom, PS5 sab available hai. Price ya booking ke baare me pucho, mai bata dunga!" });

  } catch(e) {
    console.log('Chat error:', e);
    res.json({ reply: "Batao kaunsa game chahiye? Price, deposit ya delivery ke baare me pucho!" });
  }
});

app.get('/', (req,res)=> res.send('Triumph Backend Running'));
const PORT = process.env.PORT || 10000;
app.listen(PORT, ()=> console.log('Running on '+PORT));
