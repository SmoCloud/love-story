export interface Slide {
	id: number;
	url: string;
	caption: string;
	date: string;
}

export interface VideoSlide extends Slide {
	aspect: [number, number];
}
