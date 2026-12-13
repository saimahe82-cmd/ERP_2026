import db from './api';

const handleError = (err, fallbackMessage) => {
    return { success: false, message: err?.message || fallbackMessage };
};

const rndService = {
    submitRnd: async (data) => {
        try {
            // POST /leaves requires a date range. R&D is a record, not a leave,
            // so anchor it to the activity date (or today) instead of failing.
            const requestDate = data.date || new Date().toISOString().slice(0, 10);
            const request = await db.addRequest({
                type: 'R&D',
                leaveType: 'rnd',
                fromDate: requestDate,
                toDate: requestDate,
                activityType: data.activityType,
                title: data.title,
                domain: data.domain,
                abstract: data.abstract,
                // Journal details
                journalName: data.journalName,
                issn: data.issn,
                indexedIn: data.indexedIn,
                impactFactor: data.impactFactor,
                volumeIssueYear: data.volumeIssueYear,
                doi: data.doi,
                // Conference details
                conferenceName: data.conferenceName,
                organizedBy: data.organizedBy,
                venue: data.venue,
                date: data.date,
                isbn: data.isbn,
                // Patent details
                patentTitle: data.patentTitle,
                applicationNo: data.applicationNo,
                filingDate: data.filingDate,
                patentStatus: data.patentStatus,
                // Funding details
                fundingAgency: data.fundingAgency,
                sanctionedAmount: data.sanctionedAmount,
                duration: data.duration,
                documentName: data.document?.name || data.documentName || null,
                status: 'pending',
                facultyStatus: 'approved',
                hodStatus: 'pending',
            });

            // The PDF is uploaded in a second call because it needs the created
            // request id (the server checks that the requester owns it). A failed
            // upload keeps the record but is reported back to the page.
            let attachmentError = null;
            if (data.document instanceof File) {
                try {
                    await db.uploadRndDocument(request.id, data.document);
                } catch (err) {
                    attachmentError = err?.message || 'The PDF could not be uploaded.';
                }
            }

            return { success: true, request, attachmentError };
        } catch (err) {
            return handleError(err, 'Failed to submit R&D entry');
        }
    },

    getMyRndRequests: async () => {
        try {
            const requests = await db.getMyRequests();
            return requests.filter((r) => r.leaveType === 'rnd');
        } catch {
            return [];
        }
    },
};

export default rndService;
