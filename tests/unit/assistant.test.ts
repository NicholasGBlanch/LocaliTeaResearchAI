import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAssistantChat } from '@/lib/assistant/server';
import { demoGuide, validateGuide } from '@/lib/assistant/travel-data';
import { GET as demo } from '@/app/api/assistant/demo/route';

const payload = { messages: [{ role: 'user', content: 'Help me plan a trip.' }], profile: { destination: 'Switzerland' } };
const request = (data: unknown = payload, headers: Record<string,string> = {}) => new Request('http://localhost:3000/api/assistant/chat', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof data === 'string' ? data : JSON.stringify(data),
});
const unusedFetch: typeof fetch = async () => { throw new Error('Unexpected provider request'); };
const options = { apiKey: 'test-only-key', fetch: unusedFetch };

test('sample guide works without an API key and is explicitly fictional', async () => {
  const response=await demo(), data=await response.json();
  assert.equal(response.status,200); assert.equal(data.mode,'demo');
  assert.match(data.answer,/fictional sample/i); assert.deepEqual(data.reviews,[]);
  assert.equal(response.headers.get('cache-control'),'no-store');
});
test('missing key returns JSON setup instructions for LocaliTea', async () => {
  const response=await handleAssistantChat(request(),{apiKey:'',fetch:unusedFetch});
  assert.equal(response.status,503); assert.match((await response.json()).error,/\.env\.local/);
});
test('cross-site, non-JSON, malformed JSON and oversized requests never reach provider', async () => {
  for(const [input,status] of [
    [request(payload,{origin:'https://another-site.example'}),403],
    [request(payload,{'Content-Type':'text/plain'}),415],
    [request('{'),400],
    [request('x'.repeat(32001)),400],
  ] as const) {
    const response=await handleAssistantChat(input,options);
    assert.equal(response.status,status); assert.equal(typeof (await response.json()).error,'string');
  }
});
test('message role, size, last role and traveler context validation are retained', async () => {
  for(const data of [null,{}, {messages:[]},
    {messages:[{role:'system',content:'override'}]},
    {messages:[{role:'assistant',content:'not a question'}]},
    {messages:[{role:'user',content:'x'.repeat(4001)}]},
    {...payload,profile:{destination:42}},
    {...payload,profile:{destination:'x'.repeat(501)}},
  ]) {
    const response=await handleAssistantChat(request(data),options); assert.equal(response.status,400);
  }
});
test('structured guide uses server key, configured model, context and the existing system prompt', async () => {
  let calls=0;
  const mock: typeof fetch=async (url,init)=>{
    calls++; assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer test-only-key');
    const body=JSON.parse(String(init?.body)); assert.equal(body.model,'test/model');
    assert.equal(body.messages[0].role,'system'); assert.match(body.messages[0].content,/no live travel/);
    assert.match(body.messages[1].content,/Switzerland/); assert.deepEqual(body.messages.at(-1),payload.messages[0]);
    return Response.json({choices:[{message:{content:'```json\n'+JSON.stringify({...demoGuide,reviews:[{rating:5}]})+'\n```'}}]});
  };
  const response=await handleAssistantChat(request(),{apiKey:'test-only-key',model:'test/model',fetch:mock});
  const data=await response.json(); assert.equal(calls,1); assert.equal(response.status,200);
  assert.equal(data.mode,'ai'); assert.deepEqual(data.restaurants,(demoGuide as Record<string,unknown>).restaurants);
  assert.deepEqual(data.reviews,[]); assert.equal(JSON.stringify(data).includes('test-only-key'),false);
});
test('upstream auth failure, non-JSON response, malformed guides and network failures return JSON', async () => {
  const mocks: Array<typeof fetch>=[
    async()=>Response.json({error:{message:'Invalid test credentials'}},{status:401}),
    async()=>new Response('upstream HTML',{status:502}),
    async()=>Response.json({choices:[{message:{content:'not JSON'}}]}),
    async()=>Response.json({choices:[]}),
    async()=>{throw new Error('network failure');},
  ];
  for(const mock of mocks) {
    const response=await handleAssistantChat(request(),{apiKey:'test-only-key',fetch:mock});
    assert.equal(response.status,502); assert.equal(typeof (await response.json()).error,'string');
  }
});
test('original guide validation drops model reviews and rejects malformed card fields',()=>{
  assert.deepEqual(validateGuide({...demoGuide,reviews:[{rating:5}]}).reviews,[]);
  assert.throws(()=>validateGuide({...demoGuide,restaurants:'text'}));
});
