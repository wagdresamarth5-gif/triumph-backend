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
  rent:Number, deposit:Number, name:String, phone:String, address:String,
  status:String, created:String
},{strict:false}));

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
