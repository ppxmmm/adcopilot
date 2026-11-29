import assert from 'node:assert/strict';
import {test} from 'node:test';
import {activeAt, audible, editSegment, published, validateSegment} from '../shared/domain.js';
import {draftOpenings, narrationOpenings, quietWindows} from '../backend/media.js';

const cue = {id:'cue',startTime:12,endTime:16,descriptionText:'นักเรียนเข้าห้อง',status:'approved',audioPath:'clip.mp3',audioDuration:3,approvedBy:'reviewer',approvedAt:'today'};

test('timing and text edits revoke the approval and spoken asset',()=>{
  for (const update of [{descriptionText:'นักเรียนนั่งลง'},{startTime:11},{endTime:17}]) {
    const edited=editSegment(cue,{...cue,...update});
    assert.equal(edited.status,'review');
    assert.equal(edited.source,'human');
    assert.equal(edited.approvedAt,null);
    assert.equal(edited.approvedBy,null);
    assert.equal(edited.audioPath,null);
    assert.equal(edited.audioDuration,null);
    assert.deepEqual(published([edited]),[]);
  }
  assert.equal(editSegment(cue,cue),cue);
});
test('validation rejects invalid and overlapping narration intervals',()=>{
  assert.throws(()=>validateSegment({...cue,endTime:61},60));
  assert.throws(()=>validateSegment({...cue,startTime:16},60));
  assert.throws(()=>validateSegment({...cue,descriptionText:'   '},60));
  assert.throws(()=>validateSegment(cue,60,[{startTime:15,endTime:20}]));
  assert.deepEqual(validateSegment(cue,60,[{startTime:16,endTime:20}]),{startTime:12,endTime:16,descriptionText:cue.descriptionText,deliveryMode:'inline'});
  assert.equal(validateSegment({...cue,deliveryMode:'pause'},60).deliveryMode,'pause');
  assert.throws(()=>validateSegment({...cue,deliveryMode:'unknown'},60));
});
test('only approved clips that fit are scheduled, even after seeking',()=>{
  const clips=audible([cue,{...cue,id:'draft',status:'draft'},{...cue,id:'long',audioDuration:5},{...cue,id:'silent',audioPath:null}]);
  assert.deepEqual(clips,[cue]);
  const extended={...cue,deliveryMode:'pause',audioDuration:5};
  assert.deepEqual(audible([extended]),[extended]);
  assert.equal(activeAt(clips,11.99),undefined);
  assert.equal(activeAt(clips,12),cue);
  assert.equal(activeAt(clips,14.5),cue);
  assert.equal(activeAt(clips,15),undefined);
  assert.equal(activeAt(clips,12.1),cue);
});
test('FFmpeg silence parsing clips windows to the video bounds',()=>{
  assert.deepEqual(quietWindows('silence_start: 0\nsilence_end: 4.5\nsilence_start: 9\nsilence_end: 17',16),[[0,4.5],[9,16]]);
});
test('a continuous soundtrack still gets spaced slots at scene changes',()=>{
  const cuts=Array.from({length:40},(_,index)=>(index+1)*8);
  const slots=narrationOpenings([],cuts,332);
  assert.ok(slots.length>=8);
  assert.ok(slots[0][0]<2);
  assert.ok(slots.at(-1)[0]>200);
  for (let index=1;index<slots.length;index++) assert.ok(slots[index][0]>=slots[index-1][1]);
  assert.deepEqual(narrationOpenings([],[],60),[]);
  assert.equal(narrationOpenings([[1,20]],[5],60)[0][0],1.4);
});
test('AI fills sparse narration windows with pauses across the video',()=>{
  const approved={startTime:.5,endTime:5,status:'approved'};
  const {candidates,openings}=draftOpenings([[0,5.37]],[.07],97.56,[approved]);
  assert.deepEqual(candidates,[[.5,5]]);
  assert.equal(openings[0].deliveryMode,'inline');
  assert.deepEqual(openings.slice(1).map(cue=>[cue.startTime,cue.deliveryMode]),[
    [20.4,'pause'],[40.4,'pause'],[60.4,'pause'],[80.4,'pause']
  ]);
  const silent=draftOpenings([[0,60]],[],60,[]);
  assert.deepEqual(silent.openings.map(cue=>cue.deliveryMode),['inline','inline','inline']);
});
