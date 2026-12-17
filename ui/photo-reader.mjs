import {readFinalAnswer} from "./photo-answer.mjs";
import {desktopRequest} from "./desktop.mjs";

export async function readPhoto(photo, {signal, onReading}) {
  const image = await (await fetch(photo, {signal})).blob();
  onReading();
  const response = await desktopRequest("read", image, signal);
  const result = await response.json();
  if(result?.engine==="UniMERNet Small")return result.answer?{answer:result.answer,text:result.latex}:{answer:null,text:result.latex,issue:"unsupported"};
  return readFinalAnswer(result);
}
