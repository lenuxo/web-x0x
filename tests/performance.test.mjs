import test from 'node:test'
import assert from 'node:assert/strict'
import { DrumMachine, initialPerformance, initialVoice } from '../dist/engine/drum-machine.js'

function studio(bpm = 120) {
  const machine = new DrumMachine()
  machine.setTempo(bpm)
  machine.setTrackSequenceMode('A','kick','euclidean')
  machine.setEuclidean('A','kick',{ steps: 7, pulses: 4, weakChance: 52, fillEvery: 2, fillRepeats: 3, mutation: [0,1,4,6] })
  machine.setEuclideanAccent('A','kick', 0, true)
  machine.setStep('A','bassA',1,{ kind:'bass',note:39,accent:true,slide:false })
  machine.setStep('A','break',1,{ kind:'break',slice:4,repeats:1 })
  const context = { currentTime: 0, state:'running', resume:async()=>{} }
  const events = []
  machine.audio = {
    context, prepareDemoLoop(){}, stop(){}, mix(){}, cancelSequence(){}, clearBreakBuffers(){},
    trigger(hit,time){ events.push([hit.track,time,hit.velocity]) },
    triggerBass(id,tone,hit,from,time,duration,tied){ events.push([id,time,hit.note,tone.cutoff,duration,tied,from]) },
    triggerBreak(voice,hit,time,slice,gate){ events.push([voice.id,time,hit.repeats,slice,gate]) },
  }
  function advance(seconds) {
    const end = context.currentTime + seconds
    while (context.currentTime < end) {
      context.currentTime = Math.min(end, context.currentTime + 0.011)
      machine.tick()
    }
  }
  return { machine, context, events, advance }
}

const live = { ...initialPerformance, x:72, y:82, depth:40, swing:24, period:8,
  voices:Object.fromEntries(['kick','bassA','break'].map(id=>[id,{ ...initialVoice,amount:100,offset:-17 }])) }
const seq=(p,id)=>p.tracks.find(t=>t.id===id)
const rounded=events=>events.map(row=>row.map(n=>typeof n==='number'?Number(n.toFixed(6)):n))

for (const [bpm,bars] of [[40,1],[120,2],[240,4]]) {
  test(`capture ${bars} bars at ${bpm} BPM matches scheduled events after JSON reload`,async()=>{
    const {machine:m,events,advance,context}=studio(bpm)
    const duration=15/bpm
    const length=bars*16
    const before=m.exportProject()
    try {
      m.setPerformance(live)
      await m.captureBars(bars)
      advance(duration*length+0.032)
      assert.equal(m.getSnapshot().capture.status,'ready')
      const take=m.getCapture()
      assert.equal(take.length,length)
      assert.equal(seq(take,'kick').mode,undefined)
      assert.ok(seq(take,'bassA').expression[1].cutoff>480)
      assert.ok(seq(take,'break').steps[1].repeats>1)
      assert.ok(seq(take,'kick').steps.some(hit=>hit?.timing?.repeats>1))
      const first=events.filter(e=>e[1]<duration*length+0.025-1e-8)
      assert.deepEqual(m.exportProject(),before)
      m.stop()
      context.currentTime=0
      events.length=0
      await m.previewCapture()
      advance(duration*length+0.032)
      assert.deepEqual(rounded(events.filter(e=>e[1]<duration*length+0.025-1e-8)),rounded(first))
      assert.deepEqual(m.exportProject(),before)
      m.writeCapture('B')
      const saved=JSON.parse(JSON.stringify(m.exportProject()))
      assert.deepEqual(saved.patterns.B,JSON.parse(JSON.stringify(take)))
      assert.deepEqual(saved.patterns.A,before.patterns.A)
      m.restoreEdit('undo')
      assert.deepEqual(m.exportProject(),before)
      m.loadProject(saved)
      m.queuePattern('B')
      context.currentTime=0
      events.length=0
      await m.play()
      advance(duration*length+0.032)
      assert.deepEqual(rounded(events.filter(e=>e[1]<duration*length+0.025-1e-8)),rounded(first))
    } finally {m.stop()}
  })
}

test('rapid XY and routing edits do not touch history, voice baselines or persistence',async()=>{
  const {machine:m,events,advance}=studio()
  const before=m.exportProject()
  const rev=m.getSnapshot().revision
  for(let i=0;i<1000;i++) m.setPerformance({...live,x:i%101,y:i%75})
  assert.deepEqual(m.exportProject(),before)
  assert.equal(m.getSnapshot().revision,rev)
  assert.throws(()=>m.setPerformance({...live,swing:NaN}))
  m.setPerformance({...live,macroBypass:true,grooveBypass:true})
  try {
    await m.play()
    advance(0.3)
    const bass=events.find(e=>e[0]==='bassA')
    assert.equal(bass[1],0.15)
    assert.equal(bass[3],480)
    assert.equal(events.find(e=>e[0]==='break')[2],1)
    m.resetPerformance()
    assert.deepEqual(m.exportProject(),before)
  } finally {m.stop()}
})

test('arming mid-bar waits for the next downbeat and interruption never commits a partial take',async()=>{
  const {machine:m,advance,context}=studio()
  try {
    await m.play()
    advance(.6)
    await m.captureBars(1)
    advance(1.3)
    assert.equal(m.getSnapshot().capture.status,'armed')
    advance(.14)
    assert.equal(m.getSnapshot().capture.progress,1)
    context.currentTime+=1
    advance(.2)
    assert.equal(m.getSnapshot().capture.status,'idle')
    assert.throws(()=>m.writeCapture('B'))
    await m.captureBars(1)
    m.stop()
    assert.equal(m.getSnapshot().capture.status,'idle')
  } finally {m.stop()}
})

test('microtiming can anticipate subdivisions but cannot cross the bar start, and per-track bypass wins',async()=>{
  const {machine:m,events,advance}=studio(40)
  m.setPerformance({...live,swing:0,voices:{bassA:{...initialVoice,offset:-20},break:{...live.voices.break,bypass:true}}})
  m.setStep('A','bassA',0,{kind:'bass',note:39,accent:false,slide:false})
  try {
    await m.play()
    advance(.5)
    const times=events.filter(e=>e[0]==='bassA').map(e=>e[1])
    assert.deepEqual(rounded([times])[0],[.025,.325])
    assert.equal(events.find(e=>e[0]==='break')[1],.4)
  } finally {m.stop()}
})

test('reverse routing, tempo-locked modulation and separate bypass switches preserve neutral values', async () => {
  const {machine:m,events,advance,context}=studio()
  m.setStep('A','bassA',0,{kind:'bass',note:39,accent:false,slide:false})
  m.setStep('A','bassA',4,{kind:'bass',note:39,accent:false,slide:false})
  const settings={...live,depth:100,x:100,grooveBypass:true,voices:{bassA:{...initialVoice,amount:-100}}}
  try {
    m.setPerformance(settings)
    await m.play()
    advance(.6)
    assert.deepEqual(events.filter(e=>e[0]==='bassA').map(e=>e[3]),[480,354,100])
    m.stop()
    events.length=0
    context.currentTime=0
    m.setPerformance({...settings,modulationBypass:true})
    await m.play()
    advance(.6)
    assert.deepEqual(events.filter(e=>e[0]==='bassA').map(e=>e[3]),[100,100,100])
  } finally {m.stop()}
})

test('clipped slide groups are reported and an invalid captured timing is rejected on import',async()=>{
  const {machine:m,advance}=studio()
  m.setPatternLength('A',32)
  m.setStep('A','bassA',15,{kind:'bass',note:39,accent:false,slide:true})
  m.setStep('A','bassA',16,{kind:'bass',note:51,accent:false,slide:false})
  try {
    await m.captureBars(1)
    advance(2.05)
    assert.match(m.getSnapshot().capture.warning,/滑音/)
    m.writeCapture('B')
    const saved=m.exportProject()
    seq(saved.patterns.B,'bassA').expression={1:{span:1,shift:-1}}
    assert.throws(()=>new DrumMachine(saved),/偏移/)
  } finally {m.stop()}
})
