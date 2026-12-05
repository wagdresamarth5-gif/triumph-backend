const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const nodemailer = require('nodemailer');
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

// ===== EMAIL OTP SETUP - BREVO =====
const otps = {};
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp-relay.brevo.com',
  port: Number(process.env.SMTP_PORT || 587),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  },
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000
});

// Send OTP
app.post('/api/send-otp', async (req, res) => {
  const { email } = req.body;
  if(!email || !email.includes('@')) return res.json({ok:false, error:'Invalid email'});
  const otp = Math.floor(100000 + Math.random()*900000).toString();
  otps[email] = { otp, time: Date.now() };
  try {
    await transporter.sendMail({
      from: '"Triumph Games" <' + (process.env.SMTP_FROM || process.env.SMTP_USER) + '>',
      to: email,
      subject: 'Triumph Games - Your Booking OTP is ' + otp,
      text: 'Your OTP for Triumph Games booking is: ' + otp + '. Valid for 5 minutes. Please do not share this code.',
      html: '<div style="font-family:sans-serif;padding:20px"><h2>Triumph Games</h2><p>Your booking OTP is:</p><h1 style="letter-spacing:5px;color:#C9A227">' + otp + '</h1><p>Valid for 5 minutes. Do not share this code.</p></div>'
    });
    res.json({ok:true});
  } catch(e){ console.log('OTP Mail Error:', e.message); res.json({ok:false, error: e.message}) }
});

// Verify OTP
app.post('/api/verify-otp', (req,res)=>{
  const { email, otp } = req.body;
  const saved = otps[email];
  if(saved && saved.otp === String(otp) && Date.now() - saved.time < 5*60*1000){
    delete otps[email];
    res.json({ok:true});
  } else res.json({ok:false});
});

// Games
app.get('/api/games', async (req,res)=>{ res.json(await Game.find().sort({_id:1})); });
app.post('/api/games', async (req,res)=>{ const g = new Game(req.body); await g.save(); res.json(g); });
app.put('/api/games/:id', async (req,res)=>{ res.json(await Game.findByIdAndUpdate(req.params.id, req.body, {new:true})); });
app.delete('/api/games/:id', async (req,res)=>{ await Game.findByIdAndDelete(req.params.id); res.json({ok:true}); });

// Settings
app.get('/api/settings', async (req,res)=>{ let s = await Setting.findOne(); if(!s){ s = await new Setting({email:'yourbusiness@email.com', areas:'Loni Kalbhor, Hadapsar, Fatima Nagar', upi:'yourupi@bank', adminPass:'triumph123'}).save(); } res.json(s); });
app.post('/api/settings', async (req,res)=>{ let s = await Setting.findOne(); if(s) Object.assign(s, req.body); else s = new Setting(req.body); await s.save(); res.json(s); });

// Bookings
app.get('/api/bookings', async (req,res)=>{ res.json(await Booking.find().sort({created:-1})); });
app.post('/api/bookings', async (req,res)=>{ const b = new Booking(req.body); await b.save(); res.json(b); });
app.put('/api/bookings/:id', async (req,res)=>{ res.json(await Booking.findOneAndUpdate({id:req.params.id}, req.body, {new:true})); });
app.delete('/api/bookings/:id', async (req,res)=>{ await Booking.findOneAndDelete({id:req.params.id}); res.json({ok:true}); });

app.get('/', (req,res)=> res.send('Triumph Backend Running'));

const PORT = process.env.PORT || 10000;
app.listen(PORT, ()=> console.log('Running on '+PORT));
