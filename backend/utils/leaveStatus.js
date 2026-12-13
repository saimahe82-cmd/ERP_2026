/**
 * Single place that decides the overall status of a leave/OD request from its
 * approval flags. Kept free of database access so it can be unit tested.
 */
function computeStatus(request) {
    const isEventOd = (request.odType || request.odTypeLabel || '').toLowerCase().includes('event');
    const isRejected = request.proctorStatus === 'rejected' ||
        request.classFacultyStatus === 'rejected' ||
        request.hodStatus === 'rejected' ||
        request.facultyStatus === 'rejected' ||
        (isEventOd && request.checkerStatus === 'rejected');
    const checkerSatisfied = request.checkerStatus === 'approved' || request.checkerStatus === 'not_required';
    const isApproved = request.hodStatus === 'approved' && (!isEventOd || checkerSatisfied);
    if (isRejected) return 'rejected';
    if (isApproved) return 'approved';
    return 'pending';
}

module.exports = { computeStatus };
