/**
 * Email Service Integration
 * Supports SendGrid, Mailgun, and AWS SES with template management
 */
import { sendEmail as sendViaSES } from "./email";

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  html: string;
  text: string;
  variables: string[];
}

export interface EmailOptions {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  templateId?: string;
  variables?: Record<string, string>;
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  configurationSetName?: string;
  tags?: Record<string, string>;
}

// Email templates for different scenarios
export const emailTemplates: Record<string, EmailTemplate> = {
  "code-ready-community-email-verification": {
    id: "code-ready-community-email-verification",
    name: "Code Ready Community email verification",
    subject: "Verify your Code Ready Community registration",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><h2>Confirm your Code Ready Community email</h2><p>Hello {{fullName}},</p><p>Your community registration confirmation ID is <strong>{{confirmationId}}</strong>. Keep it for connecting this registration to your Paeds Resus account later.</p><p>Confirm this email address to receive session-specific joining information and Calendar invitations for Code Ready Community.</p><p><a href="{{verifyUrl}}">Verify my email</a></p><p>This link expires in {{expiryMinutes}} minutes and can be used once.</p><p>If you did not register, you can ignore this message.</p></div>`,
    text: `Confirm your Code Ready Community email\n\nHello {{fullName}},\n\nYour community registration confirmation ID is {{confirmationId}}. Keep it for connecting this registration to your Paeds Resus account later.\n\nVerify your email to receive session-specific joining information and Calendar invitations: {{verifyUrl}}\n\nThis link expires in {{expiryMinutes}} minutes and can be used once.\n\nIf you did not register, ignore this message.`,
    variables: ["fullName", "confirmationId", "verifyUrl", "expiryMinutes"],
  },
  "code-ready-community-confirmation-recovery": {
    id: "code-ready-community-confirmation-recovery",
    name: "Code Ready Community confirmation ID recovery",
    subject: "Your Code Ready Community confirmation ID",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><h2>Your Code Ready Community confirmation ID</h2><p>Hello {{fullName}},</p><p>You requested the confirmation ID for your Code Ready Community registration. Keep the ID below and enter it on the Connect a previous community registration page:</p><p style="font-size: 20px;"><strong>{{confirmationIds}}</strong></p><p>This message was sent only to the verified email address on your Paeds Resus account. If you did not request it, you can ignore this message.</p></div>`,
    text: `Your Code Ready Community confirmation ID\n\nHello {{fullName}},\n\nYour Code Ready Community confirmation ID(s): {{confirmationIds}}\n\nEnter the ID on the Connect a previous community registration page to connect your verified registration to your Paeds Resus account.\n\nThis message was sent only to the verified email address on your Paeds Resus account. If you did not request it, ignore this message.`,
    variables: ["fullName", "confirmationIds"],
  },
  "code-ready-community-session-link": {
    id: "code-ready-community-session-link",
    name: "Code Ready Community session link",
    subject: "Your Code Ready Community session link",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><h2>Your Code Ready Community session is confirmed</h2><p>Hello {{fullName}},</p><p>Your email has been verified for <strong>{{sessionTitle}}</strong>.</p><p><strong>Session time:</strong> {{startsAt}}</p><p style="text-align: center; margin: 28px 0;"><a href="{{meetUrl}}" style="background: #0f766e; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold;">Join the session</a></p><p>Use the same Google account you registered with. Keep this email for the session. Calendar invitation delivery is handled separately and may arrive later.</p><p>Your confirmation ID is {{confirmationId}}.</p></div>`,
    text: `Your Code Ready Community session is confirmed\n\nHello {{fullName}},\n\nYour email has been verified for {{sessionTitle}}.\nSession time: {{startsAt}}\n\nJoin the session: {{meetUrl}}\n\nUse the same Google account you registered with. Keep this email for the session. Calendar invitation delivery is handled separately and may arrive later.\n\nYour confirmation ID is {{confirmationId}}.`,
    variables: ["fullName", "sessionTitle", "startsAt", "meetUrl", "confirmationId"],
  },
  "code-ready-community-session-reminder": {
    id: "code-ready-community-session-reminder",
    name: "Code Ready Community session reminder",
    subject: "Code Ready Community reminder — {{sessionTitle}} starts {{reminderLabel}}",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><h2>Your Code Ready Community session starts {{reminderLabel}}</h2><p>Hello {{fullName}},</p><p><strong>{{sessionTitle}}</strong></p><p><strong>Session time:</strong> {{startsAt}} EAT</p><p style="text-align: center; margin: 28px 0;"><a href="{{meetUrl}}" style="background: #0f766e; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold;">Join the session</a></p><p>Use the Google account you registered with. Registration confirms your place; attendance is recorded separately and determines any future attendance certificate or platform CPD record.</p><p>You are receiving this because you joined the remaining Code Ready Community simulations. To manage your sessions, visit <a href="{{manageUrl}}">your community sessions</a>.</p></div>`,
    text: `Your Code Ready Community session starts {{reminderLabel}}\n\nHello {{fullName}},\n\n{{sessionTitle}}\nSession time: {{startsAt}} EAT\n\nJoin the session: {{meetUrl}}\n\nUse the Google account you registered with. Registration confirms your place; attendance is recorded separately and determines any future attendance certificate or platform CPD record.`,
    variables: ["fullName", "reminderLabel", "sessionTitle", "startsAt", "meetUrl", "manageUrl", "sessionId"],
  },
  "code-ready-community-attendance-certificate": {
    id: "code-ready-community-attendance-certificate",
    name: "Code Ready Community attendance certificate",
    subject: "Your Code Ready Community attendance certificate",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><h2>Your attendance certificate is ready</h2><p>Hello {{fullName}},</p><p>Thank you for attending <strong>{{sessionTitle}}</strong>.</p><p>Your attendance certificate records {{cpdPoints}} platform CPD point. It confirms participation only and is not an AHA provider certification.</p><p><a href="{{certificateUrl}}">Download your certificate</a></p><p>Keep this private download link for your records.</p></div>`,
    text: `Your Code Ready Community attendance certificate is ready\n\nHello {{fullName}},\n\nSession: {{sessionTitle}}\nPlatform CPD points: {{cpdPoints}}\n\nDownload: {{certificateUrl}}\n\nThis confirms participation only and is not an AHA provider certification.`,
    variables: ["fullName", "sessionTitle", "cpdPoints", "certificateUrl"],
  },
  credentialReviewDecision: {
    id: "credential-review-decision",
    name: "Professional Credential Review Decision",
    subject: "Your Paeds Resus credential review is {{decision}}",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><h2>Professional credential review</h2><p>Hello {{userName}},</p><p>Your {{credentialType}} submitted to Paeds Resus has been <strong>{{decision}}</strong>.</p><p><strong>Reviewer feedback:</strong> {{reason}}</p><p>Sign in to your Professional Profile to review the credential status and next steps. A verified credential may still be subject to expiry and role-specific safety requirements.</p><p>Paeds Resus Team</p></div>`,
    text: `Professional credential review\n\nHello {{userName}},\n\nYour {{credentialType}} submitted to Paeds Resus has been {{decision}}.\n\nReviewer feedback: {{reason}}\n\nSign in to your Professional Profile to review the credential status and next steps.\n\nPaeds Resus Team`,
    variables: ["userName", "credentialType", "decision", "reason"],
  },
  institutionProviderInvitation: {
    id: "institution-provider-invitation",
    name: "Institution Provider Invitation",
    subject: "You have been invited to join {{institutionName}} on Paeds Resus",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: #1a4d4d; color: white; padding: 24px; text-align: center;">
          <h1 style="margin: 0;">Paeds Resus institution invitation</h1>
        </div>
        <div style="padding: 28px; background: #f9f9f9;">
          <p>Hello {{providerName}},</p>
          <p>{{inviterName}} invited you to join <strong>{{institutionName}}</strong> as a general institution member.</p>
          <p>This invitation grants institution access only. It does <strong>not</strong> prove competency, assign emergency authority, or accept a dated duty.</p>
          <p style="text-align: center; margin: 28px 0;"><a href="{{actionUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold;">Review invitation</a></p>
          <p style="font-size: 12px; color: #666;">Sign in using this invited email address. If this was sent in error, decline the invitation or contact your institution administrator.</p>
        </div>
      </div>
    `,
    text: `Paeds Resus institution invitation\n\nHello {{providerName}},\n\n{{inviterName}} invited you to join {{institutionName}} as a general institution member.\n\nThis grants institution access only. It does not prove competency, assign emergency authority, or accept a dated duty.\n\nReview the invitation: {{actionUrl}}\n\nSign in using this invited email address.`,
    variables: ["providerName", "inviterName", "institutionName", "actionUrl"],
  },
  providerActivation: {
    id: "provider-activation",
    name: "Provider Account Activation",
    subject: "Welcome to Paeds Resus - Activate Your Account",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0;">Welcome to Paeds Resus</h1>
          <p style="margin: 10px 0 0 0; font-size: 14px;">Paeds Resus Fellowship and Safe-Truth Platform</p>
        </div>
        <div style="padding: 30px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{providerName}},</p>
          <p>Your provider account has been created successfully! Click the button below to activate your account and get started.</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{activationLink}}" style="background: #ff6633; color: white; padding: 12px 30px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
              Activate Account
            </a>
          </div>
          <p style="font-size: 12px; color: #666;">This link expires in 24 hours. If you didn't request this, please contact support.</p>
          <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
          <p style="font-size: 12px; color: #666;">
            Paeds Resus Limited<br>
            Transforming pediatric emergency care across Kenya<br>
            Email: paedsresus254@gmail.com
          </p>
        </div>
      </div>
    `,
    text: `
      Welcome to Paeds Resus
      
      Hello {{providerName}},
      
      Your provider account has been created successfully! Click the link below to activate your account:
      
      {{activationLink}}
      
      This link expires in 24 hours.
      
      Paeds Resus Limited
      paedsresus254@gmail.com
    `,
    variables: ["providerName", "activationLink"],
  },

  courseCompletion: {
    id: "course-completion",
    name: "Course Completion Certificate",
    subject: "Congratulations! You've Completed {{courseName}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #ff6633 0%, #e55a22 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0;">🎉 Course Completed!</h1>
          <p style="margin: 10px 0 0 0; font-size: 14px;">{{courseName}}</p>
        </div>
        <div style="padding: 30px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Congratulations {{userName}},</p>
          <p>You have successfully completed {{courseName}}! Your certificate is now available for download.</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{certificateLink}}" style="background: #1a4d4d; color: white; padding: 12px 30px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
              Download Certificate
            </a>
          </div>
          <p style="margin: 20px 0; padding: 15px; background: white; border-left: 4px solid #ff6633; border-radius: 4px;">
            <strong>Next Steps:</strong><br>
            • Share your achievement on social media<br>
            • Enroll in the next course<br>
            • Join our community forum
          </p>
          <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
          <p style="font-size: 12px; color: #666;">
            Paeds Resus Limited<br>
            Email: paedsresus254@gmail.com
          </p>
        </div>
      </div>
    `,
    text: `
      Congratulations! You've Completed {{courseName}}
      
      Hello {{userName}},
      
      You have successfully completed {{courseName}}! Your certificate is now available:
      
      {{certificateLink}}
      
      Paeds Resus Limited
      paedsresus254@gmail.com
    `,
    variables: ["userName", "courseName", "certificateLink"],
  },

  churnAlert: {
    id: "churn-alert",
    name: "Churn Alert - We Miss You",
    subject: "We Miss You! Come Back to Paeds Resus",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0;">We Miss You!</h1>
          <p style="margin: 10px 0 0 0; font-size: 14px;">Continue your learning journey with us</p>
        </div>
        <div style="padding: 30px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{userName}},</p>
          <p>We noticed you haven't been active on Paeds Resus lately. We'd love to see you back!</p>
          <p style="margin: 20px 0; padding: 15px; background: white; border-left: 4px solid #ff6633; border-radius: 4px;">
            <strong>What's New:</strong><br>
            • {{newCourseCount}} new courses available<br>
            • {{eventCount}} upcoming training sessions<br>
            • {{communityUpdate}} community discussions
          </p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{dashboardLink}}" style="background: #ff6633; color: white; padding: 12px 30px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
              Return to Dashboard
            </a>
          </div>
          <p style="font-size: 12px; color: #666;">
            Special offer: {{specialOffer}}<br>
            Use code: {{promoCode}}
          </p>
          <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
          <p style="font-size: 12px; color: #666;">
            Paeds Resus Limited<br>
            Email: paedsresus254@gmail.com
          </p>
        </div>
      </div>
    `,
    text: `
      We Miss You! Come Back to Paeds Resus
      
      Hello {{userName}},
      
      We noticed you haven't been active lately. We'd love to see you back!
      
      What's New:
      • {{newCourseCount}} new courses available
      • {{eventCount}} upcoming training sessions
      • {{communityUpdate}} community discussions
      
      Return to Dashboard: {{dashboardLink}}
      
      Special offer: {{specialOffer}}
      Use code: {{promoCode}}
      
      Paeds Resus Limited
      paedsresus254@gmail.com
    `,
    variables: [
      "userName",
      "newCourseCount",
      "eventCount",
      "communityUpdate",
      "dashboardLink",
      "specialOffer",
      "promoCode",
    ],
  },

  providerLifecycleNudge: {
    id: "provider-lifecycle-nudge",
    name: "Provider lifecycle learning nudge",
    subject: "{{reminderTitle}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">Paeds Resus</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{userName}},</p>
          <p>{{reminderBody}}</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{actionLink}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">{{actionLabel}}</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{userName}},\n\n{{reminderBody}}\n\n{{actionLabel}}: {{actionLink}}\n\nPaeds Resus Limited`,
    variables: ["userName", "reminderTitle", "reminderBody", "actionLink", "actionLabel"],
  },

  enrollmentConfirmation: {
    id: "enrollment-confirmation",
    name: "Enrollment Confirmation",
    subject: "Enrollment Confirmed - {{courseName}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0;">✓ Enrollment Confirmed</h1>
          <p style="margin: 10px 0 0 0; font-size: 14px;">{{courseName}}</p>
        </div>
        <div style="padding: 30px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{userName}},</p>
          <p>Thank you for enrolling in {{courseName}}! Your enrollment has been confirmed.</p>
          <div style="margin: 20px 0; padding: 15px; background: white; border-radius: 4px; border: 1px solid #ddd;">
            <p style="margin: 0 0 10px 0;"><strong>Course Details:</strong></p>
            <p style="margin: 5px 0;">Duration: {{courseDuration}}</p>
            <p style="margin: 5px 0;">Start Date: {{startDate}}</p>
            <p style="margin: 5px 0;">Instructor: {{instructorName}}</p>
            <p style="margin: 5px 0;">Amount Paid: {{amountPaid}}</p>
          </div>
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{courseLink}}" style="background: #ff6633; color: white; padding: 12px 30px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
              Start Learning
            </a>
          </div>
          <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
          <p style="font-size: 12px; color: #666;">
            Paeds Resus Limited<br>
            Email: paedsresus254@gmail.com
          </p>
        </div>
      </div>
    `,
    text: `
      Enrollment Confirmed - {{courseName}}
      
      Hello {{userName}},
      
      Thank you for enrolling in {{courseName}}!
      
      Course Details:
      Duration: {{courseDuration}}
      Start Date: {{startDate}}
      Instructor: {{instructorName}}
      Amount Paid: {{amountPaid}}
      
      Start Learning: {{courseLink}}
      
      Paeds Resus Limited
      paedsresus254@gmail.com
    `,
    variables: ["userName", "courseName", "courseDuration", "startDate", "instructorName", "amountPaid", "courseLink"],
  },

  passwordReset: {
    id: "password-reset",
    name: "Password Reset",
    subject: "Reset your Paeds Resus password",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0;">Paeds Resus</h1>
          <p style="margin: 10px 0 0 0; font-size: 14px;">Password reset</p>
        </div>
        <div style="padding: 30px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{userName}},</p>
          <p>We received a request to reset your password. Click the button below to set a new password. This link expires in 24 hours.</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{resetLink}}" style="background: #ff6633; color: white; padding: 12px 30px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
              Reset password
            </a>
          </div>
          <p style="font-size: 12px; color: #666;">If you didn't request this, you can ignore this email. Your password will not change.</p>
          <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited · paedsresus254@gmail.com</p>
        </div>
      </div>
    `,
    text: `Hello {{userName}},\n\nReset your password: {{resetLink}}\n\nThis link expires in 24 hours. If you didn't request this, ignore this email.\n\nPaeds Resus Limited`,
    variables: ["userName", "resetLink"],
  },

  safetruthResponseReady: {
    id: "safetruth-response-ready",
    name: "Safe-Truth response ready",
    subject: "Your Safe-Truth submission – response ready",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0;">Paeds Resus</h1>
          <p style="margin: 10px 0 0 0; font-size: 14px;">Safe-Truth</p>
        </div>
        <div style="padding: 30px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{parentName}},</p>
          <p>Your Safe-Truth submission has been reviewed. You can view the response and any follow-up in your dashboard.</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="{{dashboardLink}}" style="background: #ff6633; color: white; padding: 12px 30px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">View dashboard</a>
          </div>
          <p style="font-size: 12px; color: #666;">Thank you for helping improve pediatric care.</p>
          <p style="font-size: 12px; color: #666;">If you don't see our emails, please check your spam or promotions folder.</p>
          <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited · paedsresus254@gmail.com</p>
        </div>
      </div>
    `,
    text: `Hello {{parentName}},\n\nYour Safe-Truth submission has been reviewed. View your dashboard: {{dashboardLink}}\n\nIf you don't see our emails, check spam or promotions.\n\nPaeds Resus Limited`,
    variables: ["parentName", "dashboardLink"],
  },

  institutionalEnrollmentReminder: {
    id: "institutional-enrollment-reminder",
    name: "Institutional enrollment reminder",
    subject: "Training enrollment reminder — {{courseName}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0;">Paeds Resus</h1>
          <p style="margin: 8px 0 0 0; font-size: 14px;">Institutional training</p>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{staffName}},</p>
          <p>This is a reminder to complete enrollment for <strong>{{courseName}}</strong>.</p>
          <p><strong>Deadline:</strong> {{enrollmentDeadline}}</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{courseLink}}" style="background: #ff6633; color: white; padding: 12px 28px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Open course</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited · paedsresus254@gmail.com</p>
        </div>
      </div>
    `,
    text: `Hello {{staffName}},\n\nReminder: enroll in {{courseName}} by {{enrollmentDeadline}}.\n\n{{courseLink}}\n\nPaeds Resus Limited`,
    variables: ["staffName", "courseName", "enrollmentDeadline", "courseLink"],
  },

  institutionalCourseCompletion: {
    id: "institutional-course-completion",
    name: "Institutional course completion",
    subject: "Congratulations — {{courseName}} completed",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #ff6633 0%, #e55a22 100%); color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0;">Course completed</h1>
          <p style="margin: 8px 0 0 0; font-size: 14px;">{{courseName}}</p>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Congratulations {{staffName}},</p>
          <p>You have completed <strong>{{courseName}}</strong>.</p>
          <p><strong>Certificate:</strong> {{certificateNumber}}<br><strong>Completion date:</strong> {{completionDate}}</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{dashboardLink}}" style="background: #1a4d4d; color: white; padding: 12px 28px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">View dashboard</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Congratulations {{staffName}},\n\nYou completed {{courseName}}.\nCertificate: {{certificateNumber}}\nDate: {{completionDate}}\n\n{{dashboardLink}}\n\nPaeds Resus Limited`,
    variables: ["staffName", "courseName", "certificateNumber", "completionDate", "dashboardLink"],
  },

  institutionalBatchNotice: {
    id: "institutional-batch-notice",
    name: "Institutional batch notice",
    subject: "{{subjectLine}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <p style="white-space: pre-wrap;">{{bodyMessage}}</p>
        <p><a href="{{appLink}}">Paeds Resus</a></p>
        <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
      </div>
    `,
    text: "{{bodyMessage}}\n\n{{appLink}}\n\nPaeds Resus Limited",
    variables: ["subjectLine", "bodyMessage", "appLink"],
  },

  referralNewFacility: {
    id: "referral-new-facility",
    name: "New clinical referral (facility)",
    subject: "Incoming referral — {{urgency}} — {{facilityName}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: #1a4d4d; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0;">Clinical referral notification</h2>
        </div>
        <div style="padding: 20px; background: #f9f9f9;">
          <p>{{facilityName}},</p>
          <p>A referral has been submitted for your facility.</p>
          <p><strong>Urgency:</strong> {{urgency}}<br><strong>From:</strong> {{providerName}}<br><strong>Summary:</strong> {{patientSummary}}</p>
          <p style="font-size: 12px; color: #666;">Use your usual clinical channels to coordinate care. This message is informational only.</p>
          <p><a href="{{appLink}}">Open Paeds Resus</a></p>
        </div>
      </div>
    `,
    text: `Referral for {{facilityName}} ({{urgency}}) from {{providerName}}.\n{{patientSummary}}\n\n{{appLink}}\n\nPaeds Resus`,
    variables: ["facilityName", "providerName", "patientSummary", "urgency", "appLink"],
  },

  referralStatusProvider: {
    id: "referral-status-provider",
    name: "Referral status update (referring provider)",
    subject: "Referral update — {{newStatus}} — {{patientName}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <p>Hello,</p>
        <p>Your referral for <strong>{{patientName}}</strong> to <strong>{{facilityName}}</strong> is now: <strong>{{newStatus}}</strong>.</p>
        <p><a href="{{appLink}}">View in Paeds Resus</a></p>
        <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
      </div>
    `,
    text: `Referral update: {{patientName}} → {{facilityName}} is now {{newStatus}}.\n{{appLink}}\n\nPaeds Resus Limited`,
    variables: ["patientName", "facilityName", "newStatus", "appLink"],
  },

  referralStatusFacility: {
    id: "referral-status-facility",
    name: "Referral status update (facility contact)",
    subject: "Referral status — {{newStatus}} — {{patientName}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <p>Hello,</p>
        <p>Referral for <strong>{{patientName}}</strong> from <strong>{{referringProvider}}</strong> is now: <strong>{{newStatus}}</strong>.</p>
        <p><a href="{{appLink}}">Open Paeds Resus</a></p>
        <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
      </div>
    `,
    text: `Referral for {{patientName}} (from {{referringProvider}}) is now {{newStatus}}.\n{{appLink}}\n\nPaeds Resus Limited`,
    variables: ["patientName", "referringProvider", "newStatus", "appLink"],
  },

  certificateRenewalReminder: {
    id: "certificate-renewal-reminder",
    name: "Certificate renewal reminder",
    subject: "Renew your Paeds Resus certification",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">Certificate renewal</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{userName}},</p>
          <p>One or more of your certificates need renewal soon:</p>
          <p style="background: white; padding: 12px; border-radius: 6px; border-left: 4px solid #ff6633;">{{programSummary}}</p>
          <p>You can recertify through the platform to stay compliant.</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{renewLink}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Enrol to renew</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{userName}},\n\nYour certificates need renewal attention:\n{{programSummary}}\n\nRenew here: {{renewLink}}\n\nPaeds Resus Limited`,
    variables: ["userName", "programSummary", "renewLink"],
  },

  instructorSessionAssigned: {
    id: "instructor-session-assigned",
    name: "Instructor assigned to institutional session",
    subject: "You are assigned to teach — {{institutionName}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">Teaching assignment</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{instructorName}},</p>
          <p>You have been assigned as instructor for a session at <strong>{{institutionName}}</strong>.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: white; border-radius: 6px;">
            <tr><td style="padding: 8px 12px; border-bottom: 1px solid #eee;"><strong>Course</strong></td><td style="padding: 8px 12px;">{{courseTitle}} ({{programType}})</td></tr>
            <tr><td style="padding: 8px 12px; border-bottom: 1px solid #eee;"><strong>When</strong></td><td style="padding: 8px 12px;">{{scheduledSummary}}</td></tr>
            <tr><td style="padding: 8px 12px; border-bottom: 1px solid #eee;"><strong>Location</strong></td><td style="padding: 8px 12px;">{{locationLine}}</td></tr>
          </table>
          <p style="font-size: 14px; color: #333;"><strong>Hospital contact</strong><br/>{{contactLine}}</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{portalUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Open instructor portal</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{instructorName}},\n\nYou are assigned to teach at {{institutionName}}.\n\nCourse: {{courseTitle}} ({{programType}})\nWhen: {{scheduledSummary}}\nLocation: {{locationLine}}\n\nContact: {{contactLine}}\n\nPortal: {{portalUrl}}\n\nPaeds Resus Limited`,
    variables: [
      "instructorName",
      "institutionName",
      "courseTitle",
      "programType",
      "scheduledSummary",
      "locationLine",
      "contactLine",
      "portalUrl",
    ],
  },

  bookingWaitlistPromoted: {
    id: "booking-waitlist-promoted",
    name: "Promoted off the waitlist into a session",
    subject: "You're in — a spot opened up for {{courseTitle}}",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">You're off the waitlist</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{learnerName}},</p>
          <p>A spot opened up in <strong>{{courseTitle}}</strong> and you've been moved from the waitlist into a confirmed booking.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: white; border-radius: 6px;">
            <tr><td style="padding: 8px 12px; border-bottom: 1px solid #eee;"><strong>When</strong></td><td style="padding: 8px 12px;">{{scheduledSummary}}</td></tr>
            <tr><td style="padding: 8px 12px;"><strong>Location</strong></td><td style="padding: 8px 12px;">{{locationLine}}</td></tr>
          </table>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{dashboardUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">View my bookings</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{learnerName}},\\n\\nA spot opened up in {{courseTitle}} and you've been moved from the waitlist into a confirmed booking.\\n\\nWhen: {{scheduledSummary}}\\nLocation: {{locationLine}}\\n\\nView your bookings: {{dashboardUrl}}\\n\\nPaeds Resus Limited`,
    variables: ["learnerName", "courseTitle", "scheduledSummary", "locationLine", "dashboardUrl"],
  },

  mentorshipTierPromoted: {
    id: "mentorship-tier-promoted",
    name: "Instructor promoted to a new mentorship tier",
    subject: "You've reached {{newTier}} instructor status",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">Instructor tier update</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{instructorName}},</p>
          <p>Congratulations — you've been promoted to <strong>{{newTier}}</strong> instructor status on the platform.</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{portalUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Open instructor portal</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{instructorName}},\\n\\nCongratulations — you've been promoted to {{newTier}} instructor status on the platform.\\n\\nInstructor portal: {{portalUrl}}\\n\\nPaeds Resus Limited`,
    variables: ["instructorName", "newTier", "portalUrl"],
  },

  phase2RoleConfirmed: {
    id: "phase2-role-confirmed",
    name: "Phase 2 session role confirmed or not confirmed by instructor",
    subject: "{{outcomeHeading}} — Phase 2 session update",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">{{outcomeHeading}}</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{learnerName}},</p>
          <p>{{outcomeBody}}</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{dashboardUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">View my bookings</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{learnerName}},\\n\\n{{outcomeBody}}\\n\\nView your bookings: {{dashboardUrl}}\\n\\nPaeds Resus Limited`,
    variables: ["learnerName", "outcomeHeading", "outcomeBody", "dashboardUrl"],
  },

  retrospectiveClaimReviewed: {
    id: "retrospective-claim-reviewed",
    name: "Retrospective role claim approved or rejected by instructor",
    subject: "{{outcomeHeading}} — your role claim",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">{{outcomeHeading}}</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{claimantName}},</p>
          <p>{{outcomeBody}}</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{dashboardUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">View my bookings</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{claimantName}},\\n\\n{{outcomeBody}}\\n\\nView your bookings: {{dashboardUrl}}\\n\\nPaeds Resus Limited`,
    variables: ["claimantName", "outcomeHeading", "outcomeBody", "dashboardUrl"],
  },

  ierpInternProfileVerified: {
    id: "ierp-intern-profile-verified",
    name: "IERP intern profile verified",
    subject: "Your IERP intern profile has been verified",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><div style="background: linear-gradient(135deg, #065f46 0%, #047857 100%); color: white; padding: 24px;"><h1 style="margin: 0; font-size: 20px;">IERP profile verified</h1></div><div style="padding: 24px; background: #f9f9f9;"><p>Hello {{learnerName}},</p><p>Your IERP intern profile and deployment evidence have been reviewed and verified. You can now continue to your IERP coursework.</p><div style="text-align: center; margin: 24px 0;"><a href="{{dashboardUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Open IERP</a></div><p style="font-size: 12px; color: #666;">Paeds Resus Limited</p></div></div>`,
    text: `Hello {{learnerName}},\n\nYour IERP intern profile and deployment evidence have been reviewed and verified. You can now continue to your IERP coursework.\n\nOpen IERP: {{dashboardUrl}}\n\nPaeds Resus Limited`,
    variables: ["learnerName", "dashboardUrl"],
  },

  ierpInternProfileRejected: {
    id: "ierp-intern-profile-rejected",
    name: "IERP intern profile rejected",
    subject: "Action needed: update your IERP intern profile",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><div style="background: linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%); color: white; padding: 24px;"><h1 style="margin: 0; font-size: 20px;">Action needed on your IERP profile</h1></div><div style="padding: 24px; background: #f9f9f9;"><p>Hello {{learnerName}},</p><p>Your IERP intern profile could not be approved yet.</p><p style="padding: 14px; background: white; border-left: 4px solid #991b1b;"><strong>Reviewer reason:</strong><br>{{reviewReason}}</p><p>Please correct your profile or evidence and resubmit it.</p><div style="text-align: center; margin: 24px 0;"><a href="{{dashboardUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Review IERP profile</a></div><p style="font-size: 12px; color: #666;">Paeds Resus Limited</p></div></div>`,
    text: `Hello {{learnerName}},\n\nYour IERP intern profile could not be approved yet.\n\nReviewer reason: {{reviewReason}}\n\nReview IERP profile: {{dashboardUrl}}\n\nPaeds Resus Limited`,
    variables: ["learnerName", "reviewReason", "dashboardUrl"],
  },

  ierpInternProfileRevoked: {
    id: "ierp-intern-profile-revoked",
    name: "IERP intern profile verification revoked",
    subject: "Action needed: your IERP verification was revoked",
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;"><div style="background: linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%); color: white; padding: 24px;"><h1 style="margin: 0; font-size: 20px;">IERP verification revoked</h1></div><div style="padding: 24px; background: #f9f9f9;"><p>Hello {{learnerName}},</p><p>Your IERP intern verification has been revoked and access may be paused until the issue is resolved.</p><p style="padding: 14px; background: white; border-left: 4px solid #991b1b;"><strong>Reviewer reason:</strong><br>{{reviewReason}}</p><p>Please review your profile and contact the programme team if you need help.</p><div style="text-align: center; margin: 24px 0;"><a href="{{dashboardUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Review IERP profile</a></div><p style="font-size: 12px; color: #666;">Paeds Resus Limited</p></div></div>`,
    text: `Hello {{learnerName}},\n\nYour IERP intern verification has been revoked and access may be paused until the issue is resolved.\n\nReviewer reason: {{reviewReason}}\n\nReview IERP profile: {{dashboardUrl}}\n\nPaeds Resus Limited`,
    variables: ["learnerName", "reviewReason", "dashboardUrl"],
  },

  ierpPaymentDeadlineReminder: {
    id: "ierp-payment-deadline-reminder",
    name: "IERP payment deadline reminder",
    subject: "IERP payment deadline reminder — {{daysLabel}}",
    html: `<p>Hello {{learnerName}},</p><p>Your IERP deferred payment window ends on <strong>{{deadline}}</strong> EAT. Your remaining balance is <strong>KES {{balanceKsh}}</strong>.</p><p>Pay the remaining balance before the deadline to keep your cognitive coursework and Phase 2 access active.</p><p><a href="{{paymentUrl}}">Open IERP payment</a></p><p>Paeds Resus Limited</p>`,
    text: `Hello {{learnerName}},\n\nYour IERP deferred payment window ends on {{deadline}} EAT. Your remaining balance is KES {{balanceKsh}}.\n\nPay the remaining balance before the deadline to keep your cognitive coursework and Phase 2 access active.\n\nOpen IERP payment: {{paymentUrl}}\n\nPaeds Resus Limited`,
    variables: ["learnerName", "deadline", "balanceKsh", "daysLabel", "paymentUrl"],
  },

  ahaElearningProofApproved: {
    id: "aha-elearning-proof-approved",
    name: "AHA eLearning proof approved",
    subject: "AHA eLearning evidence approved — continue to Phase 2",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">AHA evidence approved</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{learnerName}},</p>
          <p>Your AHA Video Precourse Work and Precourse Self-Assessment certificates have been reviewed and approved. Your Phase 2 online simulation booking is now available, subject to any remaining programme requirements.</p>
          <div style="text-align: center; margin: 24px 0;"><a href="{{dashboardUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Continue to Phase 2</a></div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{learnerName}},\n\nYour AHA Video Precourse Work and Precourse Self-Assessment certificates have been approved. Your Phase 2 online simulation booking is now available, subject to any remaining programme requirements.\n\nContinue to Phase 2: {{dashboardUrl}}\n\nPaeds Resus Limited`,
    variables: ["learnerName", "dashboardUrl"],
  },

  ahaElearningProofRejected: {
    id: "aha-elearning-proof-rejected",
    name: "AHA eLearning proof rejected",
    subject: "Action needed: update your AHA eLearning evidence",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%); color: white; padding: 24px; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">Action needed on your AHA evidence</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{learnerName}},</p>
          <p>Your AHA eLearning evidence was reviewed but could not be approved yet.</p>
          <p style="padding: 14px; background: white; border-left: 4px solid #991b1b;"><strong>Reviewer reason:</strong><br>{{rejectionReason}}</p>
          <p>Please correct the evidence and submit both certificates again. Phase 2 booking remains locked until the replacement evidence is reviewed and approved.</p>
          <div style="text-align: center; margin: 24px 0;"><a href="{{dashboardUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Review and resubmit</a></div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{learnerName}},\n\nYour AHA eLearning evidence was reviewed but could not be approved yet.\n\nReviewer reason: {{rejectionReason}}\n\nCorrect the evidence and submit both certificates again. Phase 2 booking remains locked until approval.\n\nReview and resubmit: {{dashboardUrl}}\n\nPaeds Resus Limited`,
    variables: ["learnerName", "rejectionReason", "dashboardUrl"],
  },

  blsCourseContentUpdated: {
    id: "bls-course-content-updated",
    name: "BLS course restructured: First Aid modules removed, affected progress reset",
    subject: "Your BLS course has been updated — a quick note on your progress",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #1a4d4d 0%, #0d3333 100%); color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">Your BLS course has been updated</h1>
        </div>
        <div style="padding: 24px; background: #f9f9f9; border-radius: 0 0 8px 8px;">
          <p>Hello {{learnerName}},</p>
          <p>We've restructured the BLS Provider course to match the American Heart Association's actual BLS curriculum more closely. The three modules that covered general First Aid topics (First Aid Foundations, Allergic Reactions & Epi-pen, and Bleeding Control & Wounds) have been removed from BLS — that content belongs in our separate Heartsaver course, which already covers it in full.</p>
          <p>Because your account had progress recorded on one or more of the modules that were reorganized, we've reset that specific progress so your course accurately reflects what you've completed. Any modules unaffected by this change (Foundations, Adult/Infant/Child CPR, AED, and Choking) were not touched.</p>
          <p>We're sorry for the extra step — this only affects a small part of the course, and picking back up should be quick.</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="{{courseUrl}}" style="background: #ff6633; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">Continue my BLS course</a>
          </div>
          <p style="font-size: 12px; color: #666;">Paeds Resus Limited</p>
        </div>
      </div>
    `,
    text: `Hello {{learnerName}},\\n\\nWe've restructured the BLS Provider course to match the American Heart Association's actual BLS curriculum. The three First Aid modules (First Aid Foundations, Allergic Reactions & Epi-pen, Bleeding Control & Wounds) have been removed from BLS -- that content lives in our separate Heartsaver course instead.\\n\\nBecause your account had progress on one or more of the reorganized modules, we've reset that specific progress. Modules unaffected by this change were not touched.\\n\\nContinue your course: {{courseUrl}}\\n\\nPaeds Resus Limited`,
    variables: ["learnerName", "courseUrl"],
  },
};


/**
 * Send email using SendGrid
 * Requires SENDGRID_API_KEY environment variable
 */
export async function sendEmailViaSendGrid(options: EmailOptions): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const apiKey = process.env.SENDGRID_API_KEY;
    if (!apiKey) {
      console.error("[Email Service] SENDGRID_API_KEY is missing from environment variables.");
      throw new Error("SENDGRID_API_KEY not configured");
    }

    const sgMail = require("@sendgrid/mail");
    sgMail.setApiKey(apiKey);

    const msg = {
      to: options.to,
      from: process.env.SENDGRID_FROM_EMAIL || "noreply@paedsresus.com",
      subject: options.subject,
      html: options.html,
      text: options.text,
      cc: options.cc,
      bcc: options.bcc,
      replyTo: options.replyTo,
    };

    const response = await sgMail.send(msg);
    return {
      success: true,
      messageId: response[0]?.headers?.["x-message-id"],
    };
  } catch (error) {
    console.error("[Email Service] SendGrid Error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Send email using Mailgun
 * Requires MAILGUN_API_KEY and MAILGUN_DOMAIN environment variables
 */
export async function sendEmailViaMailgun(options: EmailOptions): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const apiKey = process.env.MAILGUN_API_KEY;
    const domain = process.env.MAILGUN_DOMAIN;

    if (!apiKey || !domain) {
      console.error("[Email Service] MAILGUN_API_KEY or MAILGUN_DOMAIN is missing from environment variables.");
      throw new Error("MAILGUN_API_KEY or MAILGUN_DOMAIN not configured");
    }

    const FormData = require("form-data");
    const Mailgun = require("mailgun.js");
    const mailgun = new Mailgun(FormData);
    const client = mailgun.client({ username: "api", key: apiKey });
    const messageData = {
      from: process.env.MAILGUN_FROM_EMAIL || `noreply@${domain}`,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      cc: options.cc,
      bcc: options.bcc,
      "h:Reply-To": options.replyTo,
    };

    const response = await client.messages.create(domain, messageData);
    return {
      success: true,
      messageId: response.id,
    };
  } catch (error) {
    console.error("[Email Service] Mailgun Error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Render email template with variables
 */
export function renderTemplate(template: EmailTemplate, variables: Record<string, string>): { subject: string; html: string; text: string } {
  let subject = template.subject;
  let html = template.html;
  let text = template.text;

  // Replace all variables
  Object.entries(variables).forEach(([key, value]) => {
    const regex = new RegExp(`{{${key}}}`, "g");
    subject = subject.replace(regex, value);
    html = html.replace(regex, value);
    text = text.replace(regex, value);
  });

  return { subject, html, text };
}

/**
 * Send email with template
 */
export async function sendEmail(
  to: string | string[],
  templateId: string,
  variables: Record<string, string>,
  provider: "sendgrid" | "mailgun" | "ses" = "sendgrid"
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const template = emailTemplates[templateId];
  if (!template) {
    return {
      success: false,
      error: `Template '${templateId}' not found`,
    };
  }

  const { subject, html, text } = renderTemplate(template, variables);

  const options: EmailOptions = {
    to,
    subject,
    html,
    text,
  };

  /** Render / cron / auth use `sendEmail(..., "sendgrid")` by default; set `EMAIL_PROVIDER=ses` on the host to force AWS SES. */
  const envOverride = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  const dispatch: "sendgrid" | "mailgun" | "ses" =
    envOverride === "ses" || envOverride === "sendgrid" || envOverride === "mailgun"
      ? envOverride
      : provider;

  const sendgridKey = process.env.SENDGRID_API_KEY?.trim();
  const hasAwsCreds =
    Boolean(process.env.AWS_ACCESS_KEY_ID?.trim()) && Boolean(process.env.AWS_SECRET_ACCESS_KEY?.trim());

  const sendSes = async () => {
    const sesResult = await sendViaSES({
      to: Array.isArray(to) ? to[0] : to,
      subject,
      htmlBody: html,
      textBody: text,
    });
    if (sesResult.success) {
      return { success: true as const, messageId: sesResult.messageId };
    }
    return { success: false as const, error: "error" in sesResult ? sesResult.error : "SES delivery failed" };
  };

  if (dispatch === "mailgun") {
    return sendEmailViaMailgun(options);
  }
  if (dispatch === "ses") {
    if (!hasAwsCreds) {
      return {
        success: false,
        error: "AWS SES not configured (set EMAIL_PROVIDER=ses, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, SES_FROM_EMAIL on the server)",
      };
    }
    console.log(`[Email Service] Sending via SES (${process.env.AWS_REGION || "us-east-1"}) template=${templateId}`);
    return sendSes();
  }
  if (dispatch === "sendgrid") {
    if (!sendgridKey) {
      return { success: false, error: "SENDGRID_API_KEY not configured" };
    }
    return sendEmailViaSendGrid(options);
  }

  // Auto: prefer SES when only AWS creds are set; if SendGrid fails, fall back to SES
  if (sendgridKey) {
    const sgResult = await sendEmailViaSendGrid(options);
    if (sgResult.success) return sgResult;
    console.warn("[Email Service] SendGrid failed, trying SES fallback:", sgResult.error);
    if (hasAwsCreds) return sendSes();
    return sgResult;
  }

  if (hasAwsCreds) {
    console.log("[Email Service] Using AWS SES (no SendGrid key)");
    return sendSes();
  }

  return { success: false, error: "No email provider configured. Set EMAIL_PROVIDER=ses and AWS credentials on the server." };
}

/**
 * Send a raw message through the configured transactional provider.
 * Campaign callers pass one recipient at a time so provider behavior is deterministic.
 */
export async function sendRawEmail(options: EmailOptions): Promise<{ success: boolean; messageId?: string; error?: string; provider?: string }> {
  const recipients = Array.isArray(options.to) ? options.to : [options.to];
  const recipient = recipients[0];
  if (recipients.length !== 1 || !recipient) {
    return { success: false, error: "Raw email dispatch requires exactly one recipient." };
  }

  const envOverride = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  const dispatch = envOverride === "ses" || envOverride === "sendgrid" || envOverride === "mailgun"
    ? envOverride
    : null;
  const hasAwsCredentials = Boolean(process.env.AWS_ACCESS_KEY_ID?.trim()) && Boolean(process.env.AWS_SECRET_ACCESS_KEY?.trim());
  if (dispatch && dispatch !== "ses") {
    return { success: false, error: "Governed NERP delivery requires the installed AWS SES transport.", provider: dispatch };
  }

  const sendSes = async () => {
    const result = await sendViaSES({
      to: recipient,
      subject: options.subject,
      htmlBody: options.html || "",
      textBody: options.text,
      configurationSetName: options.configurationSetName,
      tags: options.tags,
    });
    return result.success
      ? { success: true as const, messageId: result.messageId, provider: "ses" }
      : { success: false as const, error: "error" in result ? result.error : "SES delivery failed", provider: "ses" };
  };

  if (dispatch === "ses" || !dispatch) {
    if (!hasAwsCredentials) return { success: false, error: "AWS SES credentials not configured", provider: "ses" };
    return sendSes();
  }
  return { success: false, error: "No supported email provider configured", provider: "none" };
}

export function getRawEmailProviderStatus() {
  const override = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  const hasSes = Boolean(process.env.AWS_ACCESS_KEY_ID?.trim() && process.env.AWS_SECRET_ACCESS_KEY?.trim());
  const provider = override && override !== "ses"
    ? override
    : hasSes
      ? "ses"
      : "none";
  return { ready: provider === "ses" && hasSes, provider } as const;
}
