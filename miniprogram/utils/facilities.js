module.exports = (items, type, distance) => items
  .filter(f => !type || f.type === type)
  .map(f => ({...f, distance:distance(f.nodeCode)}))
  .sort((a,b)=>(a.distance ?? Infinity)-(b.distance ?? Infinity))
