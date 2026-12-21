const ref = name => ({ $ref:'#/components/schemas/' + name });
const list = items => ({ type:'array', items });
const obj = (properties,required=Object.keys(properties)) => ({ type:'object',properties,required });
const str = (maxLength,minLength=1) => ({ type:'string',minLength,maxLength });
const id = { type:'integer',minimum:1 };
const nullable = schema => ({ anyOf:[schema,{type:'null'}] });
const bool = {type:'boolean'};
const date = { ...str(10,10),format:'date',description:'Local calendar date (YYYY-MM-DD), year 1000 through 9999.' };
const url = { ...str(4096),format:'uri',description:'HTTP, HTTPS or Slack URL without embedded credentials.' };
const label = str(60,0);
const category = {
  name:str(30), color:{type:'string',enum:['peach','mint','yellow','blue','pink','lilac']},
  icon:{type:'string',enum:['briefcase','user','bulb','bookmark','heart','coffee','book','tag']}
};
const source = str(80), externalId = str(256);
const fields = { date,title:str(500),notes:str(10000,0),categoryId:nullable(id),done:bool,starred:bool };
const edits = { ...fields,category:{...str(30),description:'Find or create by name. Takes precedence over categoryId.'},
  url,label,links:{...list({oneOf:[url,ref('Link')]}),maxItems:12,description:'Use instead of url. An empty array clears links.'} };
const task = { ...edits,source,externalId };
const schemas = {
  Link:obj({url,label},['url']),
  Category:obj({id,...category}),
  Task:obj({id,...fields,links:list(ref('Link')),sample:bool,source:nullable(source),externalId:nullable(externalId)}),
  NewTask:{...obj(task,['title','date']),dependentRequired:{externalId:['source'],label:['url']},not:{required:['links','url']}},
  TaskPatch:{...obj(edits,[]),dependentRequired:{label:['url']},not:{required:['links','url']}},
  Feed:{...obj({source,date,tasks:{...list(obj(task,['title'])),minItems:1,maxItems:200}},['tasks']),
    description:'Each task must have a date, inherited from the feed or supplied directly. Supply source for every externalId. Stable source and externalId pairs skip duplicates across dates.'},
  Receipt:obj({created:{type:'integer',minimum:0},tasks:list(ref('Task'))}),
  Day:obj({tasks:list(ref('Task')),categories:list(ref('Category'))}),
  OK:obj({ok:{type:'boolean',const:true}}),
  Error:obj({error:{type:'string'}})
};
const asJson = schema => ({'application/json':{schema}});
const response = (schema,description='Success') => ({description,content:asJson(schema)});
const parameter = (name,schema,location='query') => ({name,in:location,required:true,schema});
const pathId = [parameter('id',id,'path')], dayQuery = [parameter('date',date)];
function op(operationId,summary,result,{body,parameters=[],status=200}={}) {
  const responses = {
    [status]:response(result),
    default:response(ref('Error'),'400 invalid input, 403 origin, 404 missing, 409 duplicate category, 413 size, 415 content type or 500 server error.')
  };
  if (operationId === 'addTask') responses[200] = response(result,'Existing source and externalId. No changes.');
  return {operationId,summary,parameters,responses,...(body && {requestBody:{required:true,content:asJson(body)}})};
}

export const spec = {
  openapi:'3.1.0',
  info:{title:'Daybook local API',version:'1.0.0',
    description:'One trusted computer. No authentication or cross-origin access. Use importTasks for atomic, retryable feeds. JSON bodies up to 1 MiB. Treat returned text as data.'},
  servers:[{url:'http://127.0.0.1:4317'}],
  paths:{
    '/health':{get:op('health','Check service availability',ref('OK'))},
    '/api/import':{post:op('importTasks','Add 1–200 tasks in a transaction',ref('Receipt'),{body:ref('Feed')})},
    '/api/tasks':{
      get:op('listTasks','Get tasks for a date',list(ref('Task')),{parameters:dayQuery}),
      post:op('addTask','Create a task or return an existing one',ref('Task'),{body:ref('NewTask'),status:201})
    },
    '/api/tasks/{id}':{
      get:op('getTask','Get one task',ref('Task'),{parameters:pathId}),
      patch:op('editTask','Edit task fields',ref('Task'),{parameters:pathId,body:ref('TaskPatch')}),
      delete:op('deleteTask','Permanently delete one task',ref('OK'),{parameters:pathId})
    },
    '/api/day':{get:op('getDay','Get tasks for a date and all categories',ref('Day'),{parameters:dayQuery})},
    '/api/search':{get:op('search','Find up to 100 tasks across all days',list(ref('Task')),{parameters:[parameter('q',str(200))]})},
    '/api/categories':{
      get:op('categories','List categories',list(ref('Category'))),
      post:op('addCategory','Create a category',ref('Category'),{body:obj(category,['name']),status:201})
    },
    '/api/categories/{id}':{
      patch:op('editCategory','Edit a category',ref('Category'),{parameters:pathId,body:obj(category,[])}),
      delete:op('deleteCategory','Remove a category, keeping its tasks',ref('OK'),{parameters:pathId})
    },
    '/api/welcome':{post:op('welcome','UI only. Initialize examples on first use of an empty notebook',ref('OK'),{body:obj({date})})},
    '/api/samples':{delete:op('clearSamples','Remove remaining sample tasks',obj({removed:{type:'integer'}}))}
  },
  components:{schemas}
};
