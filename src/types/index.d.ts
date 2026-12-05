import { ObjectId } from "mongodb";
export interface Product {
    _id?: ObjectId;
    title: string;
    shortDescription: string;
    fullDescription: string;
    price: number;
    category: string;
    images: string[];
    stock: number;
    rating: number;
    sizes: string[];
    colors: string[];
    featured: boolean;
    createdAt: Date;
    updatedAt: Date;
}
export interface Job {
    _id?: ObjectId;
    title: string;
    department: string;
    location: string;
    type: "full-time" | "part-time" | "internship" | "contract";
    description: string;
    requirements: string[];
    ageRequirement?: {
        minAge: number;
        maxAge: number;
    };
    status: "open" | "closed";
    postedBy: string;
    createdAt: Date;
    updatedAt: Date;
}
export interface Application {
    _id?: ObjectId;
    jobId: string;
    userId: string;
    applicantName: string;
    email: string;
    phone: string;
    age: number;
    resumeUrl: string;
    resumeText?: string;
    coverLetter: string;
    status: "pending" | "accepted" | "rejected";
    appliedAt: Date;
    reviewedAt?: Date;
}
export interface Interview {
    _id?: ObjectId;
    applicationId: string;
    jobId: string;
    userId: string;
    questions: {
        id: string;
        question: string;
        category: "interpersonal" | "skill";
    }[];
    answers: {
        questionId: string;
        answer: string;
    }[];
    status: "pending" | "in_progress" | "completed";
    score: number | null;
    feedback: string | null;
    securityEvents?: InterviewSecurityEvent[];
    createdAt: Date;
    completedAt?: Date;
}
export type InterviewSecurityEventType = "screenshot_shortcut" | "window_blur" | "visibility_hidden";
export interface InterviewSecurityEvent {
    type: InterviewSecurityEventType;
    firstDetectedAt: Date;
    lastDetectedAt: Date;
    attemptCount: number;
}
export interface WishlistItem {
    _id?: ObjectId;
    userId: string;
    productId: string;
    addedAt: Date;
}
export interface ChatMessage {
    _id?: ObjectId;
    userId: string;
    role: "user" | "assistant";
    content: string;
    createdAt: Date;
    sessionId: string;
}
export interface Review {
    _id?: ObjectId;
    productId: string;
    userId: string;
    userName: string;
    userImage?: string;
    content: string;
    rating?: number;
    parentId: string | null;
    likes: string[];
    createdAt: Date;
}
export interface Service {
    _id?: ObjectId;
    title: string;
    description: string;
    icon: string;
    order: number;
    createdAt: Date;
    updatedAt: Date;
}
export interface TeamMember {
    _id?: ObjectId;
    name: string;
    designation: string;
    description: string;
    image: string;
    order: number;
    createdAt: Date;
    updatedAt: Date;
}
//# sourceMappingURL=index.d.ts.map