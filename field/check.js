const fs=require('node:fs'),path=require('node:path')
const schema={
 底图:'楼层,底图版本,原点,正X方向,正Z方向,采集日期,复核人',
 节点:'节点编号,楼层,名称,类型,X,Z,采集日期,复核人',
 通道:'起点,终点,实测米,方向,通行备注,采集日期,复核人',
 摊位:'摊位编号,名称,门口节点,中心X,中心Z,宽米,深米,采集日期,复核人',
 商品:'商品编号,摊位编号,名称,分类,单价元,单位,在售,采集日期,复核人',
 设施:'设施编号,节点编号,名称,类型,开放时间,采集日期,复核人',
 路线:'测试编号,起点,终点,时段,预测米,实走米,到达,结果说明,采集日期,复核人'
}
function parse(text){
 const rows=[];let row=[],s='',quoted=false
 for(let i=0;i<text.length;i++){
  const c=text[i]
  if(c==='"'){
   if(quoted&&text[i+1]==='"'){s+='"';i++}else quoted=!quoted
  }else if(!quoted&&(c===','||c==='\n')){
   row.push(s.trim());s=''
   if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[]}
  }else s+=c
 }
 if(quoted)throw Error('引号未闭合')
 return rows
}
function validate(dir){
 const errors=[],ids={},edges=new Set()
 for(const [key,header] of Object.entries(schema)){
  const rows=parse(fs.readFileSync(path.join(dir,key+'.csv'),'utf8').replace(/^\uFEFF/,'')+'\n')
  if(rows.shift()?.join(',')!==header)throw Error(key+'表头不符')
  if(!rows.length)errors.push(key+'未采集')
  ids[key]=new Set()
  rows.forEach((r,i)=>{
   const fail=m=>errors.push(key+' 第'+(i+2)+'行 '+m)
   const cols=header.split(',')
   if(r.length!==cols.length)return fail('列数不符')
   const obj=Object.fromEntries(cols.map((k,j)=>[k,r[j]]))
   if(key!=='通道'){
    if(ids[key].has(r[0]))fail('编号重复')
    ids[key].add(r[0])
   }
   for(const [k,v] of Object.entries(obj)){
    if(!v&&k==='实走米'&&obj.到达==='否')continue
    if(!v)return fail(k+'缺失')
    if(/米$|单价元|[XZ]$/.test(k)&&(!Number.isFinite(Number(v))||(!/[XZ]$/.test(k)&&Number(v)<0)))fail(k+'无效')
    if(['宽米','深米','实测米'].includes(k)&&Number(v)<=0)fail(k+'须为正数')
    if(['起点','终点','门口节点','节点编号'].includes(k)&&key!=='节点'&&!ids.节点.has(v))fail('找不到节点 '+v)
    if(['到达','在售'].includes(k)&&!['是','否'].includes(v))fail(k+'应填是或否')
   }
   const date=new Date(obj.采集日期)
   if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==obj.采集日期)fail('日期不正确')
   if(key==='节点'&&!ids.底图.has(obj.楼层))fail('楼层缺少底图')
   if(key==='商品'&&!ids.摊位.has(obj.摊位编号))fail('找不到摊位')
   if(key==='通道'){
    if(r[0]===r[1]||!['单向','双向'].includes(obj.方向))fail('通道方向错误')
    edges.add(r[0]);edges.add(r[1])
   }
  })
 }
 for(const n of ids.节点)if(!edges.has(n))errors.push('孤立节点 '+n)
 return errors
}
module.exports={schema,validate}
if(require.main===module){
 const errors=validate(process.argv[2]||__dirname)
 console.log(errors.length?errors.join('\n'):'结构检查通过，仍需现场核验')
 process.exitCode=errors.length?1:0
}
