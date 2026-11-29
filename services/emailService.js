import axios from 'axios';

/**
 * Send email using MSG91
 * @param {Array} recipients - Array of recipient objects (to: [{name, email}], variables: {key: value})
 * @param {string} templateId - MSG91 template ID
 * @param {Array} [attachments=[]] - Optional array of attachment objects
 * @returns {Promise<any>}
 */
export const sendEmail = async (recipients, templateId, attachments = []) => {
  const authKey = process.env.MSG91_AUTH_KEY;
  const domain = process.env.MSG91_DOMAIN;
  const fromName = process.env.MSG91_FROM_NAME;
  const fromEmail = process.env.MSG91_FROM_EMAIL;

  if (!authKey || !domain || !fromEmail) {
    console.warn('MSG91 configuration is incomplete. Check environment variables.');
    return { success: false, message: 'MSG91 not configured' };
  }

  const payload = {
    recipients,
    from: {
      name: fromName,
      email: fromEmail
    },
    domain,
    template_id: templateId
  };

  if (attachments && attachments.length > 0) {
    payload.attachments = attachments.map(att => ({
      fileName: att.name,
      file: `data:application/pdf;base64,${att.content}`
    }));
  }

  const options = {
    method: 'POST',
    url: 'https://control.msg91.com/api/v5/email/send',
    headers: {
      accept: 'application/json',
      authkey: authKey,
      'content-type': 'application/json'
    },
    data: payload
  };

  try {
    const { data } = await axios.request(options);
    console.log('MSG91 Email Response:', data);
    return data;
  } catch (error) {
    if (error.response && error.response.data) {
      console.error('MSG91 Email Error Details:', JSON.stringify(error.response.data, null, 2));
    } else {
      console.error('MSG91 Email Error:', error.message);
    }
    throw error;
  }
};

/**
 * Send a single email to one recipient
 * @param {string} toEmail - Recipient email
 * @param {string} toName - Recipient name
 * @param {string} templateId - MSG91 template ID
 * @param {Object} [variables={}] - Template variables
 * @returns {Promise<any>}
 */
export const sendSingleEmail = async (toEmail, toName, templateId, variables = {}) => {
  const recipients = [
    {
      to: [
        {
          name: toName,
          email: toEmail
        }
      ],
      variables
    }
  ];
  return sendEmail(recipients, templateId);
};

export default {
  sendEmail,
  sendSingleEmail
};
