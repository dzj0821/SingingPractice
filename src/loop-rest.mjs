/** A cancellable, wall-clock gap shared by sentence and A/B loops. */
export class LoopRest {
  constructor(delayMs=500) {
    this.delayMs=delayMs;
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    this.timer=undefined;
    this.generation=0;
  }
  get pending(){return this.timer!==undefined;}
  /** @param {()=>void} resume */
  start(resume){
    if(this.pending)return;
    const generation=++this.generation;
    this.timer=setTimeout(()=>{this.timer=undefined;if(generation===this.generation)resume();},this.delayMs);
  }
  cancel(){++this.generation;if(this.timer!==undefined)clearTimeout(this.timer);this.timer=undefined;}
}
